//! Reading podcast feeds. They're all meant to be RSS, or Atom now and then, but they're written by thousands of different programs, so this
//! takes whatever it can make sense of and leaves the rest. It also reads and writes OPML, which is how podcast apps hand over a list of shows.
use crate::audio::live::letters;
use quick_xml::{Reader, events::{BytesStart, Event}};
use std::collections::HashSet;
use url::Url;

#[derive(Default, Debug, Clone)]
pub struct Feed { pub name: String, pub by: String, pub about: String, pub home: String, pub art: String, /** It says it's moved here. */ pub moved: String, /** A story told in order, so it's best begun at the beginning. */ pub serial: bool, pub items: Vec<Item> }
/// `at` is when it came out, in seconds since 1970, and nought if it doesn't say. The same goes for `secs`, `size`, `no` and `season`.
#[derive(Default, Debug, Clone, PartialEq)]
pub struct Item { pub guid: String, pub title: String, pub about: String, pub url: String, pub at: i64, pub secs: f64, pub size: i64, pub no: u32, pub season: u32 }

/// Around a link in a show's notes: its address, what it says, and where it ends. Nothing typed by a person has these in it.
const LINK: [char; 3] = ['\u{1}', '\u{2}', '\u{3}'];
/// Notes longer than this are nearly always a transcript.
const LONG: usize = 24_000;

pub fn text(b: &[u8]) -> String {
    let wide = |b: &[u8], f: fn([u8; 2]) -> u16| String::from_utf16_lossy(&b.as_chunks::<2>().0.iter().map(|&c| f(c)).collect::<Vec<_>>());
    match b { [0xff, 0xfe, r @ ..] => wide(r, u16::from_le_bytes), [0xfe, 0xff, r @ ..] => wide(r, u16::from_be_bytes), [0xef, 0xbb, 0xbf, r @ ..] | r => letters(r) }
}

fn reader(s: &str) -> Reader<&[u8]> {
    let mut r = Reader::from_str(s);
    let c = r.config_mut();
    (c.allow_dangling_amp, c.allow_unmatched_ends, c.check_end_names) = (true, true, false);
    r
}
fn attr(e: &BytesStart, k: &str) -> String {
    e.html_attributes().with_checks(false).flatten().find(|a| a.key.as_ref().eq_ignore_ascii_case(k)).map_or(String::new(), |a| entities(&a.value).trim().to_string())
}

/// `from` is where it came from, for addresses that leave that part out.
pub fn read(b: &[u8], from: &Url) -> Result<Feed, String> {
    let s = text(b);
    let web = |u: &str| if u.trim().is_empty() { String::new() } else { from.join(u.trim()).ok().filter(|u| matches!(u.scheme(), "http" | "https")).map_or(String::new(), String::from) };
    let (mut r, mut f, mut path, mut it, mut found) = (reader(s.trim_start()), Feed::default(), Vec::<(String, String)>::new(), None::<Item>, false);
    // How good a match the sound that's been picked is, so a video doesn't win over it.
    let (mut best, mut notes, mut intro) = (0, 0, 0);
    loop {
        let e = match r.read_event() { Ok(e) => e, Err(_) => break };
        let empty = matches!(e, Event::Empty(_));
        match e {
            Event::Eof => break,
            Event::Text(t) => if let Some(p) = path.last_mut() { p.1.push_str(&t) },
            Event::CData(t) => if let Some(p) = path.last_mut() { p.1.push_str(&t) },
            Event::GeneralRef(g) => if let Some(p) = path.last_mut() { match entity(&g) { Some(c) => p.1.push(c), None => p.1 += &format!("&{};", &*g) } },
            Event::Start(e) | Event::Empty(e) => {
                let k = e.name().as_ref().to_ascii_lowercase();
                match (k.as_str(), &mut it) {
                    ("rss" | "feed" | "rdf:rdf" | "channel", _) => found = true,
                    ("item" | "entry", None) => { it = Some(Item::default()); (best, notes) = (0, 0) }
                    ("enclosure", Some(i)) => sound(i, &mut best, 4, web(&attr(&e, "url")), &attr(&e, "type"), &attr(&e, "length")),
                    ("media:content", Some(i)) => sound(i, &mut best, 0, web(&attr(&e, "url")), &attr(&e, "type"), &attr(&e, "filesize")),
                    ("link" | "atom:link", i) if !attr(&e, "href").is_empty() => match (attr(&e, "rel").as_str(), i) {
                        ("enclosure", Some(i)) => sound(i, &mut best, 4, web(&attr(&e, "href")), &attr(&e, "type"), &attr(&e, "length")),
                        ("" | "alternate", None) if f.home.is_empty() => f.home = web(&attr(&e, "href")),
                        _ => {}
                    },
                    ("itunes:image", None) => { let u = web(&attr(&e, "href")); if !u.is_empty() { f.art = u } }
                    // Notes written as part of the page itself. The ends of its lines are all that matter.
                    ("p" | "br" | "div" | "li", _) => if let Some(p) = path.last_mut() { p.1.push_str("<br>") },
                    _ => {}
                }
                if !empty { path.push((k, String::new())) }
            }
            Event::End(e) => {
                // Something left open further in is closed along with this.
                let name = e.name().as_ref().to_ascii_lowercase();
                let Some(n) = path.iter().rposition(|p| p.0 == name) else { continue };
                path.truncate(n + 1);
                let (k, t) = path.pop().unwrap_or_default();
                let up = path.last().map_or("", |p| p.0.as_str()).to_string();
                match (up.as_str(), k.as_str(), &mut it) {
                    (_, "item" | "entry", i) => if let Some(mut i) = i.take() && !i.url.is_empty() {
                        if i.guid.is_empty() { i.guid = i.url.clone() }
                        if i.title.is_empty() { i.title = "An episode with no name".into() }
                        f.items.push(i);
                    },
                    ("item" | "entry", k, Some(i)) => match k {
                        "title" => if i.title.is_empty() { i.title = line(&t) },
                        "guid" | "id" => i.guid = clean(&t),
                        "pubdate" | "published" | "dc:date" => if let Some(at) = date(&t) { i.at = at },
                        "updated" => if i.at == 0 { i.at = date(&t).unwrap_or(0) },
                        "itunes:duration" => i.secs = length(&t),
                        "itunes:episode" => i.no = t.trim().parse().unwrap_or(0),
                        "itunes:season" => i.season = t.trim().parse().unwrap_or(0),
                        "content:encoded" | "content" | "description" | "itunes:summary" | "summary" => { let n = rank(k); if n > notes && !t.trim().is_empty() { i.about = notes_of(&t); if !i.about.is_empty() { notes = n } } }
                        _ => {}
                    },
                    ("channel" | "feed", k, None) => match k {
                        "title" => f.name = line(&t),
                        "itunes:author" => f.by = line(&t),
                        "link" => if !t.trim().is_empty() { f.home = web(&t) },
                        "description" | "itunes:summary" | "subtitle" => { let n = rank(k); if n > intro && !t.trim().is_empty() { f.about = notes_of(&t); intro = n } }
                        "itunes:new-feed-url" => f.moved = web(&t),
                        "itunes:type" => f.serial = t.trim().eq_ignore_ascii_case("serial"),
                        "logo" | "icon" => if f.art.is_empty() { f.art = web(&t) },
                        _ => {}
                    },
                    ("image", "url", None) => if f.art.is_empty() { f.art = web(&t) },
                    ("author" | "itunes:owner", "name" | "itunes:name", None) => if f.by.is_empty() { f.by = line(&t) },
                    // The words inside tags that are part of the notes belong to the notes.
                    (u, _, _) if !matches!(u, "" | "rss" | "channel" | "feed" | "item" | "entry" | "rdf:rdf") => if let Some(p) = path.last_mut() { p.1.push_str(&t) },
                    _ => {}
                }
            }
            _ => {}
        }
    }
    if !found { return Err("that isn’t a podcast feed".into()) }
    // Some feeds have the same episode in them twice.
    let mut had = HashSet::new();
    f.items.retain(|i| had.insert(i.guid.clone()));
    if f.name.is_empty() { f.name = from.host_str().unwrap_or("A podcast").trim_start_matches("www.").to_string() }
    Ok(f)
}

/// Which of an episode's descriptions says the most.
fn rank(k: &str) -> u8 { match k { "content:encoded" | "content" => 4, "description" => 3, "itunes:summary" | "summary" => 2, _ => 1 } }

/// Takes this sound for the episode if it's better than what it's got.
fn sound(i: &mut Item, best: &mut u8, more: u8, url: String, kind: &str, size: &str) {
    if url.is_empty() { return }
    let kind = kind.to_ascii_lowercase();
    let end = ending(&url);
    let n = if kind.starts_with("audio/") || matches!(end.as_str(), "mp3" | "m4a" | "m4b" | "aac" | "ogg" | "opus" | "oga" | "flac" | "wav") { 3 } else if kind.starts_with("video/") || matches!(end.as_str(), "mp4" | "m4v") { 1 }
        else if kind.is_empty() || kind.contains("octet-stream") { if more > 0 { 1 } else { 0 } } else { 0 };
    if n == 0 || n + more <= *best { return }
    (*best, i.url, i.size) = (n + more, url, size.trim().parse().ok().filter(|n| *n > 1000).unwrap_or(0));
}
/// The letters after the last full stop in an address's path.
pub fn ending(url: &str) -> String {
    Url::parse(url).ok().and_then(|u| u.path().rsplit('/').next()?.rsplit_once('.').map(|x| x.1.to_ascii_lowercase())).filter(|e| (2..=4).contains(&e.len()) && e.bytes().all(|c| c.is_ascii_alphanumeric())).unwrap_or_default()
}

fn clean(s: &str) -> String { s.chars().filter(|c| !c.is_control()).collect::<String>().trim().to_string() }
/// A name, on one line. Some are written as if they were web pages.
fn line(s: &str) -> String {
    let s = if s.contains('&') { entities(s) } else { s.into() };
    let s = if s.contains("</") || s.contains("<br") { plain(&s) } else { s };
    s.split(|c: char| c.is_whitespace() || c.is_control()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ").chars().take(400).collect()
}
fn notes_of(s: &str) -> String {
    let s: String = s.chars().filter(|c| !c.is_control() || *c == '\n' || *c == '\t').collect();
    let low = s.to_ascii_lowercase();
    let mut t = if ["<p", "<br", "<a ", "<div", "<li", "<span", "<h", "</"].iter().any(|t| low.contains(t)) { plain(&s) } else { neat(&if s.contains('&') { entities(&s) } else { s }) };
    if t.len() > LONG { let mut n = LONG; while !t.is_char_boundary(n) { n -= 1 } t.truncate(n); if t.rfind(LINK[0]) > t.rfind(LINK[2]) { t.truncate(t.rfind(LINK[0]).unwrap_or(0)) } t.push('…') }
    t
}
/// At most one empty line at a time, and no spaces at the ends of any.
fn neat(s: &str) -> String {
    let (mut out, mut gap) = (String::new(), 0);
    for l in s.lines() {
        let l = l.split([' ', '\t', '\u{a0}']).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
        if l.is_empty() { gap += 1; continue }
        if !out.is_empty() { out.push_str(if gap > 0 { "\n\n" } else { "\n" }) }
        out.push_str(&l);
        gap = 0;
    }
    out
}

/// What a web page says, without the page: just the words, the lines they're on, and where the links go.
pub fn plain(s: &str) -> String {
    let (mut out, mut r, mut link) = (String::new(), s, false);
    let words = |out: &mut String, t: &str| for c in entities(t).chars() { let c = if c.is_whitespace() { ' ' } else { c }; if !(c == ' ' && out.ends_with([' ', '\n'])) { out.push(c) } };
    while let Some(i) = r.find('<') {
        words(&mut out, &r[..i]);
        r = &r[i..];
        if r.starts_with("<!--") { r = r.find("-->").map_or("", |n| &r[n + 3..]); continue }
        // A lone < is only that.
        if !r[1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/' || c == '!') { out.push('<'); r = &r[1..]; continue }
        let Some(n) = r.find('>') else { break };
        let tag = &r[1..n];
        r = &r[n + 1..];
        let name = tag.trim_start_matches('/').split(|c: char| c.is_whitespace() || c == '/').next().unwrap_or("").to_ascii_lowercase();
        let shut = tag.starts_with('/');
        match name.as_str() {
            "script" | "style" if !shut => { let end = format!("</{name}"); r = r.to_ascii_lowercase().find(&end).map_or("", |n| &r[n..]) }
            "br" => out.push('\n'),
            "p" | "ul" | "ol" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "blockquote" | "hr" | "table" => out.push_str("\n\n"),
            "div" | "tr" => out.push('\n'),
            "li" => if !shut { out.push_str("\n• ") },
            "a" => {
                if link { out.push(LINK[2]); link = false }
                let to = attr(&BytesStart::from_content(tag, 1), "href");
                if !shut && (to.starts_with("http://") || to.starts_with("https://")) { link = true; out.push(LINK[0]); out.extend(to.chars().filter(|c| !c.is_whitespace() && !c.is_control())); out.push(LINK[1]) }
            }
            _ => {}
        }
    }
    words(&mut out, r);
    if link { out.push(LINK[2]) }
    neat(&out)
}

/// `&amp;` and its many friends. The ones that aren't known stay as they are.
fn entities(s: &str) -> String {
    let (mut out, mut r) = (String::with_capacity(s.len()), s);
    while let Some(i) = r.find('&') {
        out.push_str(&r[..i]);
        r = &r[i + 1..];
        match r.char_indices().take(12).find(|c| c.1 == ';').and_then(|(n, _)| Some((n, entity(&r[..n])?))) { Some((n, c)) => { out.push(c); r = &r[n + 1..] } None => out.push('&') }
    }
    out + r
}
fn entity(n: &str) -> Option<char> {
    if let Some(n) = n.strip_prefix('#') {
        let v = n.strip_prefix(['x', 'X']).map_or_else(|| n.parse().ok(), |h| u32::from_str_radix(h, 16).ok())?;
        // Numbers in this stretch were meant as old Windows letters.
        if (0x80..0xa0).contains(&v) { return letters(&[v as u8]).chars().next() }
        return char::from_u32(v).filter(|c| !c.is_control() || *c == '\n').or(Some(' '));
    }
    const ALL: &str = "amp& lt< gt> quot\" apos' nbsp\u{a0} rsquo’ lsquo‘ rdquo” ldquo“ sbquo‚ bdquo„ ndash– mdash— hellip… bull• middot· copy© reg® trade™ deg° pound£ euro€ yen¥ cent¢ sect§ para¶ laquo« raquo» times× divide÷ frac12½ frac14¼ frac34¾ iexcl¡ iquest¿ \
        agrave\u{e0} aacute\u{e1} acirc\u{e2} atilde\u{e3} auml\u{e4} aring\u{e5} aelig\u{e6} ccedil\u{e7} egrave\u{e8} eacute\u{e9} ecirc\u{ea} euml\u{eb} igrave\u{ec} iacute\u{ed} icirc\u{ee} iuml\u{ef} ntilde\u{f1} ograve\u{f2} oacute\u{f3} ocirc\u{f4} otilde\u{f5} ouml\u{f6} oslash\u{f8} ugrave\u{f9} uacute\u{fa} ucirc\u{fb} uuml\u{fc} yacute\u{fd} yuml\u{ff} szlig\u{df} oelig\u{153} scaron\u{161} \
        Agrave\u{c0} Aacute\u{c1} Acirc\u{c2} Atilde\u{c3} Auml\u{c4} Aring\u{c5} AElig\u{c6} Ccedil\u{c7} Egrave\u{c8} Eacute\u{c9} Ecirc\u{ca} Euml\u{cb} Iacute\u{cd} Ntilde\u{d1} Oacute\u{d3} Ocirc\u{d4} Ouml\u{d6} Oslash\u{d8} Uacute\u{da} Uuml\u{dc}";
    // Split on plain spaces only: one of the letters in there is a space of another kind.
    ALL.split(' ').find_map(|e| { let c = e.chars().next_back()?; (&e[..e.len() - c.len_utf8()] == n).then_some(c) })
}

/// "1:02:03", "62:03" or "3723", in seconds.
pub fn length(s: &str) -> f64 {
    let mut t = 0.0;
    for p in s.trim().split(':') { let Ok(n) = p.trim().parse::<f64>() else { return 0.0 }; t = t * 60.0 + n }
    if t.is_finite() && (0.0..360_000.0).contains(&t) { t } else { 0.0 }
}

/// "Tue, 22 Dec 2026 09:00:00 +0100", or "2026-12-22T09:00:00Z", in seconds since 1970.
pub fn date(s: &str) -> Option<i64> {
    let s = s.trim();
    let clock = |t: &str| -> Option<i64> { let mut p = t.split(':').map(|x| x.split('.').next().unwrap_or("").parse::<i64>().ok()); Some(p.next()?? * 3600 + p.next()?? * 60 + p.next().flatten().unwrap_or(0)) };
    let zone = |z: &str| -> i64 {
        let n: String = z.chars().filter(char::is_ascii_digit).collect();
        if (z.starts_with(['+', '-']) || z.starts_with('−')) && n.len() >= 2 { let (h, m) = (n[..2].parse().unwrap_or(0), n.get(2..4).and_then(|m| m.parse().ok()).unwrap_or(0)); return (h * 3600 + m * 60) * if z.starts_with('+') { 1 } else { -1 } }
        3600 * match z { "EST" | "CDT" => -5, "EDT" => -4, "CST" | "MDT" => -6, "MST" | "PDT" => -7, "PST" => -8, "BST" | "CET" => 1, "CEST" => 2, _ => 0 }
    };
    let b = s.as_bytes();
    if b.len() >= 10 && b[4] == b'-' && b[7] == b'-' {
        let day = days(s.get(..4)?.parse().ok()?, s.get(5..7)?.parse().ok()?, s.get(8..10)?.parse().ok()?)?;
        let t = s.get(11..).unwrap_or("").trim();
        let n = t.find(['Z', 'z', '+', '-', ' ']).unwrap_or(t.len());
        return Some(day * 86400 + clock(&t[..n]).unwrap_or(0) - zone(t[n..].trim()));
    }
    let w: Vec<&str> = s.split([' ', ',', '\t', '\n']).filter(|w| !w.is_empty()).collect();
    let i = w.iter().position(|w| w.len() <= 2 && w.parse::<u32>().is_ok())?;
    // Day and month, either way round.
    let month = |w: &str| ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].iter().position(|m| w.to_ascii_lowercase().starts_with(m)).map(|m| m as i64 + 1);
    let m = month(w.get(i + 1)?).or_else(|| month(w.get(i.checked_sub(1)?)?))?;
    let at = if month(w[i + 1]).is_some() { i + 2 } else { i + 1 };
    let y: i64 = w.get(at)?.parse().ok()?;
    let day = days(if y < 70 { y + 2000 } else if y < 100 { y + 1900 } else { y }, m, w[i].parse().ok()?)?;
    Some(day * 86400 + w.get(at + 1).and_then(|t| clock(t)).unwrap_or(0) - w.get(at + 2).map_or(0, |z| zone(z)))
}
/// Days from 1970 to a day in the calendar.
fn days(y: i64, m: i64, d: i64) -> Option<i64> {
    if !(1900..2200).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) { return None }
    let y = if m <= 2 { y - 1 } else { y };
    let (era, n) = (y / 400, y % 400);
    Some(era * 146097 + n * 365 + n / 4 - n / 100 + (153 * ((m + 9) % 12) + 2) / 5 + d - 1 - 719468)
}
/// The other way: a day as 2026-12-24.
pub fn day(at: i64) -> String {
    let z = at.div_euclid(86400) + 719468;
    let (era, n) = (z.div_euclid(146097), z.rem_euclid(146097));
    let y = (n - n / 1460 + n / 36524 - n / 146096) / 365;
    let d = n - (365 * y + y / 4 - y / 100);
    let m = (5 * d + 2) / 153;
    let month = if m < 10 { m + 3 } else { m - 9 };
    format!("{:04}-{month:02}-{:02}", y + era * 400 + i64::from(month <= 2), d - (153 * m + 2) / 5 + 1)
}

/// The feed a web page says it has.
pub fn beside(b: &[u8], from: &Url) -> Option<Url> {
    let s = text(b);
    let low = s.to_ascii_lowercase();
    low.match_indices("<link").find_map(|(i, _)| {
        let n = low[i..].find('>')?;
        let e = BytesStart::from_content(s[i + 1..i + n].trim_end_matches('/'), 4);
        let kind = attr(&e, "type").to_ascii_lowercase();
        (kind.contains("rss") || kind.contains("atom")).then(|| from.join(&attr(&e, "href")).ok()).flatten().filter(|u| !u.path().contains("comments"))
    })
}

/// The shows in a list from another podcast app: what each is called, and where its feed is.
pub fn outline(b: &[u8]) -> Result<Vec<(String, String)>, String> {
    let s = text(b);
    let (mut r, mut l, mut had, mut opml) = (reader(s.trim_start()), Vec::<(String, String)>::new(), HashSet::new(), false);
    loop {
        match r.read_event() {
            Ok(Event::Eof) | Err(_) => break,
            Ok(Event::Start(e) | Event::Empty(e)) => match e.name().as_ref().to_ascii_lowercase().as_str() {
                "opml" => opml = true,
                "outline" => {
                    let url = attr(&e, "xmlUrl");
                    if !url.is_empty() && had.insert(url.clone()) { let n = attr(&e, "text"); l.push((line(&if n.is_empty() { attr(&e, "title") } else { n }), url)) }
                }
                _ => {}
            },
            _ => {}
        }
    }
    if !opml { return Err("that isn’t a list from a podcast app".into()) }
    if l.is_empty() { return Err("there are no podcasts in that list".into()) }
    Ok(l)
}
pub fn write_outline(l: &[(String, String, String)]) -> String {
    let safe = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;");
    let rows: String = l.iter().map(|(name, url, home)| format!("    <outline type=\"rss\" text=\"{0}\" title=\"{0}\" xmlUrl=\"{1}\" htmlUrl=\"{2}\"/>\n", safe(name), safe(url), safe(home))).collect();
    format!("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<opml version=\"2.0\">\n  <head><title>Podcasts from Nocturne</title></head>\n  <body>\n{rows}  </body>\n</opml>\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at() -> Url { Url::parse("https://pod.example/shows/feed.xml").unwrap() }

    #[test]
    fn an_ordinary_feed() {
        let f = read(br#"<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
 <title>Night &amp; Day</title><link>https://pod.example</link><atom:link href="https://pod.example/shows/feed.xml" rel="self"/>
 <description><![CDATA[<p>All about <b>dusk</b>.</p>]]></description>
 <image><url>/small.png</url><title>Not the name</title><link>https://wrong.example</link></image>
 <itunes:author>Ada &#38; Bo</itunes:author><itunes:image href="https://pod.example/art.jpg?a=1&amp;b=2"/><itunes:type>Serial</itunes:type>
 <item><title>Two</title><guid isPermaLink="false"> two </guid><pubDate>Tue, 22 Dec 2026 09:00:00 +0100</pubDate><itunes:duration>1:02:03</itunes:duration>
  <itunes:episode>2</itunes:episode><itunes:season>3</itunes:season><enclosure url="https://cdn.example/two.mp3?x=1&amp;y=2" length="41000000" type="audio/mpeg"/>
  <description>Short</description><content:encoded><![CDATA[<p>Hello &amp; welcome</p><p>See <a href="https://a.example/?q=1&amp;r=2">the <i>page</i></a>.</p><ul><li>One</li><li>Two</li></ul><script>no()</script>]]></content:encoded></item>
 <item><title>One</title><enclosure url="one.m4a" type="audio/x-m4a"/><itunes:duration>95</itunes:duration></item>
 <item><title>Only words</title><description>No sound in this one</description></item>
</channel></rss>"#, &at()).unwrap();
        assert_eq!((f.name.as_str(), f.by.as_str(), f.about.as_str(), f.home.as_str(), f.art.as_str(), f.serial), ("Night & Day", "Ada & Bo", "All about dusk.", "https://pod.example/", "https://pod.example/art.jpg?a=1&b=2", true));
        assert_eq!(f.items.len(), 2);
        let i = &f.items[0];
        assert_eq!((i.guid.as_str(), i.url.as_str(), i.secs, i.size, i.no, i.season, i.at), ("two", "https://cdn.example/two.mp3?x=1&y=2", 3723.0, 41_000_000, 2, 3, 1_797_926_400));
        assert_eq!(i.about, "Hello & welcome\n\nSee \u{1}https://a.example/?q=1&r=2\u{2}the page\u{3}.\n\n• One\n• Two");
        assert_eq!((f.items[1].url.as_str(), f.items[1].guid.as_str()), ("https://pod.example/shows/one.m4a", "https://pod.example/shows/one.m4a"));
    }

    #[test]
    fn untidy_feeds_still_work() {
        // Letters that aren't UTF-8, an & by itself, one nobody's heard of, tags left open, a video beside the sound, the same thing twice.
        let mut b = b"\n <rss><channel><title>Caf\xe9 R&B &nbsp;&wat; &rsquo;24</title><item><title>A &lt;b&gt;bold&lt;/b&gt; start</title><enclosure type='video/mp4' url='http://x.example/a.mp4'/><enclosure type='audio/mpeg' url='http://x.example/a.mp3' length='0'/><description>Line one\nLine two &amp;amp; more<br></description></item>".to_vec();
        b.extend(b"<item><guid>g</guid><enclosure url='http://x.example/b.mp3'></enclosure><pubDate>nonsense</pubDate><itunes:duration>soon</itunes:duration></item><item><guid>g</guid><enclosure url='http://x.example/b.mp3'/></item><item><title>Cut off he");
        let f = read(&b, &at()).unwrap();
        assert_eq!(f.name, "Café R&B &wat; ’24");
        assert_eq!(f.items.iter().map(|i| (i.title.as_str(), i.url.as_str(), i.at, i.secs, i.size)).collect::<Vec<_>>(), [("A bold start", "http://x.example/a.mp3", 0, 0.0, 0), ("An episode with no name", "http://x.example/b.mp3", 0, 0.0, 0)]);
        assert!(read(b"<!doctype html><html><body>Hi", &at()).is_err() && read(b"", &at()).is_err() && read(b"{}", &at()).is_err());
        let wide: Vec<u8> = [0xff, 0xfe].into_iter().chain("<rss><channel><title>Wide</title></channel></rss>".encode_utf16().flat_map(u16::to_le_bytes)).collect();
        assert_eq!(read(&wide, &at()).unwrap().name, "Wide");
    }

    #[test]
    fn atom_too() {
        let f = read(br#"<feed xmlns="http://www.w3.org/2005/Atom"><title>Atomic</title><link rel="self" href="x"/><link href="https://a.example/"/><author><name>Cy</name></author>
            <entry><id>1</id><title>First</title><updated>2026-01-02T03:04:05Z</updated><link rel="enclosure" type="audio/ogg" href="/1.ogg" length="5000"/><content type="xhtml"><div><p>One <b>two</b></p><p>three</p></div></content></entry></feed>"#, &at()).unwrap();
        assert_eq!((f.name.as_str(), f.by.as_str(), f.home.as_str(), f.items[0].url.as_str(), f.items[0].at, f.items[0].size), ("Atomic", "Cy", "https://a.example/", "https://pod.example/1.ogg", 1_767_323_045, 5000));
        assert!(f.items[0].about.contains("One two") && f.items[0].about.contains("\nthree") && f.items[0].title == "First", "{:?}", f.items[0]);
    }

    #[test]
    fn dates_and_lengths() {
        for (s, n) in [("Thu, 01 Jan 1970 00:00:00 GMT", 0), ("Sat, 04 Sep 2021 18:47:12 GMT", 1_630_781_232), ("4 Sep 21 13:47 CDT", 1_630_781_220), ("Sat, Sep 04 2021 18:47:12 +0000", 1_630_781_232), ("2021-09-04T18:47:12.5+00:00", 1_630_781_232), ("2021-09-04T20:47:12+02:00", 1_630_781_232), ("2021-09-04", 1_630_713_600), ("29 Feb 2024 00:00:00 -0130", 1_709_170_200)] { assert_eq!(date(s), Some(n), "{s}") }
        for s in ["", "yesterday", "32 Jan 2024", "Tue,", "5"] { assert_eq!(date(s), None, "{s}") }
        for n in [0, 951_782_400, 1_630_781_232, 1_709_164_800, 1_798_070_400] { let d = day(n); assert_eq!(date(&d), Some(n / 86400 * 86400), "{d}") }
        for (s, n) in [("00:31:38", 1898.0), ("35:01", 2101.0), ("1151", 1151.0), (" 90.5 ", 90.5), ("", 0.0), ("-5", 0.0), ("1h", 0.0)] { assert_eq!(length(s), n, "{s}") }
    }

    #[test]
    fn lists_go_there_and_back() {
        let l = [("A & \"B\"".to_string(), "https://a.example/f?x=1&y=2".to_string(), "https://a.example".to_string()), ("<C>".into(), "http://c.example/rss".into(), String::new())];
        assert_eq!(outline(write_outline(&l).as_bytes()).unwrap(), l.map(|x| (x.0, x.1)));
        // From an app that puts them in groups, and spells things its own way.
        let l = outline(b"<opml><body><outline text='News'><outline title='One' xmlURL='http://o.example/1'/><outline text='Two' xmlUrl='http://o.example/2'></outline></outline><outline text='Two' xmlUrl='http://o.example/2'/></body></opml>").unwrap();
        assert_eq!(l, [("One".to_string(), "http://o.example/1".to_string()), ("Two".into(), "http://o.example/2".into())]);
        assert!(outline(b"<rss/>").is_err() && outline(b"<opml><body/></opml>").is_err());
    }

    #[test]
    fn a_page_points_at_its_feed() {
        let p = b"<html><head><LINK rel='alternate' type='application/rss+xml' href='/comments/feed'><link rel=\"stylesheet\" href=\"a.css\"><link rel=\"alternate\" type=\"application/rss+xml\" title=\"x\" href=\"/feed?a=1&amp;b=2\" /></head>";
        assert_eq!(beside(p, &at()).unwrap().as_str(), "https://pod.example/feed?a=1&b=2");
        assert!(beside(b"<html>", &at()).is_none());
    }

    /// cargo test --lib real_feeds -- --ignored --nocapture, with NOCTURNE_FEEDS set to a folder of saved ones.
    #[test]
    #[ignore = "needs saved feeds"]
    fn real_feeds() {
        for e in std::fs::read_dir(std::env::var("NOCTURNE_FEEDS").unwrap()).unwrap().flatten() {
            let b = std::fs::read(e.path()).unwrap();
            let t = std::time::Instant::now();
            match read(&b, &at()) {
                Ok(f) => { println!("\n{:?} in {:?}: {} | {} | {} | {} | {} episodes, {} undated, {} with no length, {} with no notes\n  {:?}", e.file_name(), t.elapsed(), f.name, f.by, f.home, f.art, f.items.len(), f.items.iter().filter(|i| i.at == 0).count(), f.items.iter().filter(|i| i.secs == 0.0).count(), f.items.iter().filter(|i| i.about.is_empty()).count(), f.about); for i in f.items.iter().take(1) { println!("  {} {} {} {}\n{}", i.title, day(i.at), i.secs, i.url, i.about) } }
                Err(x) => println!("\n{:?}: {x}", e.file_name()),
            }
        }
    }
}
