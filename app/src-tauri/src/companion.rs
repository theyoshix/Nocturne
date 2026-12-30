//! Lunaris's only way out. The page writes what's sent, but it goes from here, so the rules hold whatever the page does: nothing leaves this
//! PC and your own network unless cloud models are switched on, an API key only ever goes to the server it was saved for, and the page can
//! say which key to use but never see one. Keys are kept in Windows Credential Manager.
use crate::library::Library;
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, io::{BufRead, BufReader, Read}, net::{Ipv4Addr, Ipv6Addr}, sync::Mutex, time::Duration};
use url::{Host, Url};
use windows::{Win32::Security::Credentials::{CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree, CredReadW, CredWriteW}, core::{HRESULT, HSTRING, PWSTR}};

type Res<T> = Result<T, String>;

/// How a server wants to be spoken to. Nearly everything but Claude goes by OpenAI's way of doing it.
#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind { Openai, Claude }

/// What the page may know about a server: its name, whether it's here, and whether there's a key for it.
#[derive(Serialize, Debug)]
pub struct Place { host: String, local: bool, key: bool }
#[derive(Serialize, Debug, PartialEq)]
pub struct Model { id: String, name: String }
#[derive(Serialize)]
pub struct Server { name: &'static str, url: &'static str, models: Vec<Model> }
/// Where programs that run models usually answer.
const USUAL: [(&str, &str); 4] = [("LM Studio", "http://127.0.0.1:1234/v1"), ("Ollama", "http://127.0.0.1:11434/v1"), ("KoboldCpp", "http://127.0.0.1:5001/v1"), ("llama.cpp", "http://127.0.0.1:8080/v1")];

fn near4(a: Ipv4Addr) -> bool { a.is_loopback() || a.is_private() || a.is_link_local() }
fn near6(a: Ipv6Addr) -> bool { a.to_ipv4_mapped().map_or(a.is_loopback() || a.is_unique_local() || a.is_unicast_link_local(), near4) }

struct At { url: Url, host: String, /// This PC or your own network.
    local: bool, /// This very PC.
    own: bool }
/// Reads an address. One that can't be read, or that hides a name and password, isn't used at all.
fn at(base: &str) -> Res<At> {
    let url = Url::parse(base.trim().trim_end_matches('/')).map_err(|_| "that isn’t an address")?;
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() { return Err("that address has more in it than it should".into()) }
    let (local, own) = match url.host().ok_or("that isn’t an address")? {
        Host::Domain(d) => { let own = d == "localhost" || d.ends_with(".localhost"); (own || [".local", ".lan", ".home.arpa"].iter().any(|e| d.ends_with(e)), own) }
        Host::Ipv4(a) => (near4(a), a.is_loopback()),
        Host::Ipv6(a) => (near6(a), a.is_loopback()),
    };
    match url.scheme() { "https" => {} "http" if local => {} "http" => return Err("servers on the internet have to use https".into()), _ => return Err("that isn’t an address".into()) }
    let host = match url.port() { Some(p) => format!("{}:{p}", url.host_str().unwrap_or("")), None => url.host_str().unwrap_or("").into() };
    Ok(At { url, host, local, own })
}

// ---- keys
fn slot(host: &str) -> HSTRING { HSTRING::from(format!("Nocturne API key: {host}")) }
fn read_key(host: &str) -> Res<Option<String>> {
    unsafe {
        let mut c: *mut CREDENTIALW = std::ptr::null_mut();
        if let Err(e) = CredReadW(&slot(host), CRED_TYPE_GENERIC, None, &mut c) { return if missing(&e) { Ok(None) } else { Err(e.message()) } }
        let b = std::slice::from_raw_parts((*c).CredentialBlob, (*c).CredentialBlobSize as usize).to_vec();
        CredFree(c as _);
        Ok(String::from_utf8(b).ok())
    }
}
fn missing(e: &windows::core::Error) -> bool { e.code() == HRESULT::from_win32(1168) }
fn write_key(host: &str, key: Option<&str>) -> Res<()> {
    let name = slot(host);
    let Some(key) = key else { return match unsafe { CredDeleteW(&name, CRED_TYPE_GENERIC, None) } { Err(e) if !missing(&e) => Err(e.message()), _ => Ok(()) } };
    let (mut b, user) = (key.as_bytes().to_vec(), HSTRING::from("Nocturne"));
    let c = CREDENTIALW { Type: CRED_TYPE_GENERIC, TargetName: PWSTR(name.as_ptr() as _), CredentialBlobSize: b.len() as u32, CredentialBlob: b.as_mut_ptr(), Persist: CRED_PERSIST_LOCAL_MACHINE, UserName: PWSTR(user.as_ptr() as _), ..Default::default() };
    unsafe { CredWriteW(&c, 0) }.map_err(|e| e.message())
}
pub fn place(base: &str) -> Res<Place> { let a = at(base)?; Ok(Place { key: read_key(&a.host)?.is_some(), host: a.host, local: a.local }) }
/// Saves a key for one server, or takes it away.
pub fn set_key(base: &str, key: Option<&str>) -> Res<()> {
    let a = at(base)?;
    let key = key.map(str::trim).filter(|k| !k.is_empty());
    if key.is_some_and(|k| k.len() > 2000 || !k.bytes().all(|b| b.is_ascii_graphic())) { return Err("that doesn’t look like a key".into()) }
    write_key(&a.host, key)
}

/// What LM Studio says about a model that's loaded.
fn held(all: &serde_json::Value, model: &str) -> Option<u64> { all["data"].as_array()?.iter().find(|m| m["id"] == model)?["loaded_context_length"].as_u64() }

// ---- talking
pub struct Talk { agent: ureq::Agent, quick: ureq::Agent, /// Answers nobody's waiting for any more.
    stopped: Mutex<HashSet<u64>> }
impl Talk {
    pub fn new() -> Talk {
        use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
        // Never sent on to somewhere else: a server that's here could otherwise pass it all to one that isn't. For the same reason, no proxy.
        let make = |connect: u64, answer: u64| -> ureq::Agent {
            ureq::Agent::config_builder().http_status_as_error(false).max_redirects(0).proxy(None).timeout_connect(Some(Duration::from_millis(connect))).timeout_recv_response(Some(Duration::from_millis(answer)))
                .user_agent(concat!("Nocturne v", env!("CARGO_PKG_VERSION"))).tls_config(TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build()).build().into()
        };
        Talk { agent: make(8000, 600_000), quick: make(500, 1500), stopped: Mutex::default() }
    }
    /// Whether this may be spoken to at all, and what has to go with it.
    fn clear(lib: &Library, kind: Kind, a: &At) -> Res<Vec<(&'static str, String)>> {
        if !a.local && !lib.cloud()? { return Err("only local models are allowed. That can be changed in Settings > Lunaris".into()) }
        let mut h = vec![];
        if kind == Kind::Claude { h.push(("anthropic-version", "2026-10-21".into())) }
        // On your own network, a key would travel for anyone there to read.
        if (a.url.scheme() == "https" || a.own) && let Some(k) = read_key(&a.host)? { h.push(if kind == Kind::Claude { ("x-api-key", k) } else { ("authorization", format!("Bearer {k}")) }) }
        Ok(h)
    }
    pub fn models(&self, lib: &Library, kind: Kind, base: &str) -> Res<Vec<Model>> {
        let a = at(base)?;
        self.list(&self.agent, kind, &a, Self::clear(lib, kind, &a)?)
    }
    fn list(&self, by: &ureq::Agent, kind: Kind, a: &At, h: Vec<(&'static str, String)>) -> Res<Vec<Model>> {
        let mut q = by.get(format!("{}/models{}", a.url.as_str().trim_end_matches('/'), if kind == Kind::Claude { "?limit=100" } else { "" })).config().timeout_global(Some(Duration::from_secs(15))).build();
        for (k, v) in h { q = q.header(k, v) }
        let mut r = q.call().map_err(|_| format!("couldn’t reach {}", a.host))?;
        let s = read(r.body_mut().as_reader(), 4 << 20);
        if r.status().as_u16() != 200 { return Err(trouble(a, r.status().as_u16(), &s)) }
        #[derive(Deserialize)] struct One { id: String, display_name: Option<String> }
        #[derive(Deserialize)] struct All { data: Vec<One> }
        let l: All = serde_json::from_str(&s).map_err(|_| format!("{} didn’t answer like a model server", a.host))?;
        // Those that only turn words into numbers can't talk.
        Ok(l.data.into_iter().filter(|m| !m.id.to_lowercase().contains("embed")).map(|m| Model { name: m.display_name.unwrap_or_else(|| m.id.clone()), id: m.id }).collect())
    }
    /// Which of the usual programs are running on this PC.
    pub fn around(&self) -> Vec<Server> {
        std::thread::scope(|s| USUAL.map(|(name, url)| s.spawn(move || { let a = at(url).ok()?; self.list(&self.quick, Kind::Openai, &a, vec![]).ok().map(|models| Server { name, url, models }) })).into_iter().filter_map(|t| t.join().ok()?).collect())
    }
    /// How many tokens a model holds the way it's loaded now, for programs that say so. Only ever asked of this PC and your own network.
    pub fn room(&self, base: &str, model: &str) -> Option<u64> {
        let a = at(base).ok().filter(|a| a.local)?;
        let get = |path: &str| -> Option<serde_json::Value> {
            let mut u = a.url.clone(); u.set_path(path);
            let mut r = self.quick.get(u.as_str()).call().ok()?;
            if r.status().as_u16() != 200 { return None }
            serde_json::from_str(&read(r.body_mut().as_reader(), 4 << 20)).ok()
        };
        // LM Studio, then llama.cpp.
        held(&get("/api/v0/models").unwrap_or_default(), model).or_else(|| get("/props")?["default_generation_settings"]["n_ctx"].as_u64()).filter(|n| *n > 0)
    }
    /// Sends one request, and hands over the answer a piece at a time.
    pub fn ask(&self, lib: &Library, id: u64, kind: Kind, base: &str, body: &str, mut say: impl FnMut(&str) -> bool) -> Res<()> {
        let a = at(base)?;
        if body.len() > 4 << 20 || !serde_json::from_str::<serde_json::Value>(body).is_ok_and(|v| v.is_object()) { return Err("that request makes no sense".into()) }
        let h = Self::clear(lib, kind, &a)?;
        let mut q = self.agent.post(format!("{}/{}", a.url.as_str().trim_end_matches('/'), if kind == Kind::Claude { "messages" } else { "chat/completions" })).header("content-type", "application/json").header("accept", "text/event-stream");
        for (k, v) in h { q = q.header(k, v) }
        let r = q.send(body).map_err(|e| if matches!(e, ureq::Error::Timeout(_)) { format!("{} took too long", a.host) } else { format!("couldn’t reach {}", a.host) })?;
        let status = r.status().as_u16();
        let from = r.into_body().into_reader();
        if status != 200 { return Err(trouble(&a, status, &read(from, 64 << 10))) }
        for l in BufReader::new(from).lines() {
            if self.stopped.lock().unwrap_or_else(|e| e.into_inner()).remove(&id) { return Ok(()) }
            let l = l.map_err(|_| format!("{} stopped halfway", a.host))?;
            if let Some(d) = l.strip_prefix("data:") && !say(d.trim()) { return Ok(()) }
        }
        Ok(())
    }
    pub fn stop(&self, id: u64) { self.stopped.lock().unwrap_or_else(|e| e.into_inner()).insert(id); }
}
fn read(r: impl Read, most: u64) -> String { let mut b = vec![]; let _ = r.take(most).read_to_end(&mut b); String::from_utf8_lossy(&b).into() }
/// What went wrong, in the server's own words if it has any.
fn trouble(a: &At, status: u16, s: &str) -> String {
    let v: serde_json::Value = serde_json::from_str(s).unwrap_or_default();
    let said = v["error"]["message"].as_str().or(v["error"].as_str()).or(v["message"].as_str()).unwrap_or("").chars().take(300).collect::<String>();
    match status { 401 | 403 => format!("{} didn’t accept the API key", a.host), 429 if said.is_empty() => format!("{} is busy. Try again in a little while", a.host), 300..=399 => format!("{} wanted to send this somewhere else, so it wasn’t sent", a.host), _ if said.is_empty() => format!("{} had a problem ({status})", a.host), _ => format!("{} said: {}", a.host, said.trim_end_matches('.')) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::Write, net::TcpListener, sync::Arc};

    fn library(name: &str) -> (Library, std::path::PathBuf) {
        let dir = crate::tests_dir().join(format!("nocturne-companion-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        (Library::open(&dir).unwrap(), dir)
    }
    /// A server that always gives the same answer, and remembers what it was asked.
    fn server(status: &str, more: &str, body: &str) -> (String, Arc<Mutex<Vec<String>>>) {
        let (l, heard, answer) = (TcpListener::bind("127.0.0.1:0").unwrap(), Arc::new(Mutex::new(vec![])), format!("HTTP/1.1 {status}\r\n{more}content-length: {}\r\nconnection: close\r\n\r\n{body}", body.len()));
        let (base, h) = (format!("http://127.0.0.1:{}/v1", l.local_addr().unwrap().port()), heard.clone());
        std::thread::spawn(move || for s in l.incoming() {
            let mut s = s.unwrap();
            let (mut r, mut head, mut long) = (BufReader::new(s.try_clone().unwrap()), String::new(), 0);
            loop { let mut l = String::new(); if r.read_line(&mut l).unwrap_or(0) == 0 || l == "\r\n" { break } if let Some(n) = l.to_lowercase().strip_prefix("content-length:") { long = n.trim().parse().unwrap() } head += &l }
            let mut b = vec![0; long];
            r.read_exact(&mut b).unwrap();
            h.lock().unwrap().push(head + &String::from_utf8(b).unwrap());
            let _ = s.write_all(answer.as_bytes());
        });
        (base, heard)
    }

    #[test]
    fn how_much_a_model_holds() {
        let talk = Talk::new();
        let (lm, heard) = server("200 OK", "", r#"{"data":[{"id":"small","state":"not-loaded","max_context_length":262144},{"id":"big","loaded_context_length":8192}]}"#);
        assert_eq!(talk.room(&lm, "big"), Some(8192));
        assert!(heard.lock().unwrap()[0].starts_with("GET /api/v0/models "));
        assert_eq!(talk.room(&lm, "small"), None);
        let (cpp, _) = server("200 OK", "", r#"{"default_generation_settings":{"n_ctx":4096}}"#);
        assert_eq!(talk.room(&cpp, "any"), Some(4096));
        let (none, _) = server("404 Not Found", "", "");
        assert_eq!(talk.room(&none, "any"), None);
        assert_eq!(talk.room("https://api.openai.com/v1", "any"), None, "nobody on the internet is asked");
    }

    #[test]
    fn whats_here_and_whats_not() {
        for here in ["http://localhost:1234/v1", "http://127.0.0.1/v1", "http://192.168.1.20:8080", "http://10.0.0.5", "http://[::1]:5001/v1", "http://nas.local/v1", "https://box.lan", "http://[::ffff:192.168.0.2]/v1"] { assert!(at(here).unwrap().local, "{here}") }
        for away in ["https://api.anthropic.com/v1", "https://openrouter.ai/api/v1", "https://8.8.8.8/v1", "https://localhost.example.com", "https://notlocal", "https://172.32.0.1", "https://[2606:4700::1]/v1", "https://127.0.0.1.evil.com"] { assert!(!at(away).unwrap().local, "{away}") }
        for no in ["http://api.anthropic.com/v1", "file:///c:/x", "nonsense", "", "https://localhost@evil.com", "http://user:pw@127.0.0.1", "ftp://127.0.0.1"] { assert!(at(no).is_err(), "{no}") }
        // Odd ways of writing an address come out as what they really are.
        assert!(at("http://2130706433/v1").unwrap().own);
        assert!(!at("https://0x08080808/v1").unwrap().local);
    }
    #[test]
    fn nothing_goes_out_unless_its_allowed() {
        let (lib, dir) = library("gate");
        let away = at("https://api.anthropic.com/v1").unwrap();
        assert!(Talk::clear(&lib, Kind::Claude, &away).is_err());
        lib.save("ui.cloud", "off").unwrap();
        assert!(Talk::clear(&lib, Kind::Claude, &away).is_err());
        assert!(Talk::new().models(&lib, Kind::Claude, "https://api.anthropic.com/v1").unwrap_err().contains("only local"));
        assert!(Talk::new().ask(&lib, 1, Kind::Claude, "https://api.anthropic.com/v1", "{}", |_| true).unwrap_err().contains("only local"));
        lib.save("ui.cloud", "on").unwrap();
        assert!(Talk::clear(&lib, Kind::Claude, &away).is_ok());
        drop(lib);
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn a_key_goes_to_its_own_server_and_no_other() {
        let (lib, dir) = library("keys");
        let ((one, heard), (two, other)) = (server("200 OK", "", "data: hello\n\ndata: [DONE]\n\n"), server("200 OK", "", "data: hi\n\n"));
        let t = Talk::new();
        assert!(!place(&one).unwrap().key);
        set_key(&one, Some(" test-key-1 ")).unwrap();
        let (had, mut got) = (place(&one).unwrap(), vec![]);
        let sent = (t.ask(&lib, 1, Kind::Openai, &one, "{\"a\":1}", |d| { got.push(d.to_string()); true }), t.ask(&lib, 2, Kind::Claude, &one, "{}", |_| true), t.ask(&lib, 3, Kind::Openai, &two, "{}", |_| true));
        // Taken away again before anything's checked, so none is left behind if a check fails.
        set_key(&one, None).unwrap();
        assert!(had.key && had.local && !place(&one).unwrap().key);
        assert!(sent.0.is_ok() && sent.1.is_ok() && sent.2.is_ok(), "{sent:?}");
        assert_eq!(got, ["hello", "[DONE]"]);
        let (heard, other) = (heard.lock().unwrap(), other.lock().unwrap());
        assert!(heard[0].starts_with("POST /v1/chat/completions") && heard[0].contains("Bearer test-key-1") && heard[0].ends_with("{\"a\":1}"), "{}", heard[0]);
        assert!(heard[1].starts_with("POST /v1/messages") && heard[1].contains("x-api-key: test-key-1") && heard[1].contains("anthropic-version: 2026-10-21"), "{}", heard[1]);
        assert!(!other[0].contains("test-key") && !other[0].to_lowercase().contains("authorization"));
        assert!(set_key(&one, Some("two words")).is_err());
        drop(lib);
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn never_sent_on_to_somewhere_else() {
        let (lib, dir) = library("hop");
        let (end, reached) = server("200 OK", "", "data: x\n\n");
        let (hop, _) = server("307 Temporary Redirect", &format!("location: {end}/chat/completions\r\n"), "");
        assert!(Talk::new().ask(&lib, 1, Kind::Openai, &hop, "{}", |_| true).unwrap_err().contains("somewhere else"));
        assert!(reached.lock().unwrap().is_empty());
        drop(lib);
        let _ = std::fs::remove_dir_all(dir);
    }
    #[test]
    fn says_whats_wrong_and_stops_when_told() {
        let (lib, dir) = library("wrong");
        let t = Talk::new();
        let (bad, _) = server("400 Bad Request", "", r#"{"error":{"message":"no such model."}}"#);
        assert!(t.ask(&lib, 1, Kind::Openai, &bad, "{}", |_| true).unwrap_err().ends_with("said: no such model"));
        assert!(t.ask(&lib, 1, Kind::Openai, &bad, "not json", |_| true).is_err());
        let (long, _) = server("200 OK", "", &"data: x\n\n".repeat(50));
        let mut n = 0;
        t.ask(&lib, 7, Kind::Openai, &long, "{}", |_| { n += 1; if n == 3 { t.stop(7) } true }).unwrap();
        assert_eq!(n, 3);
        let (list, _) = server("200 OK", "", r#"{"data":[{"id":"qwen"},{"id":"nomic-embed-text"},{"id":"c","display_name":"C"}]}"#);
        assert_eq!(t.models(&lib, Kind::Openai, &list).unwrap(), [Model { id: "qwen".into(), name: "qwen".into() }, Model { id: "c".into(), name: "C".into() }]);
        drop(lib);
        let _ = std::fs::remove_dir_all(dir);
    }
}
