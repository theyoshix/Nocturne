//! The want list: songs you heard somewhere and don't have yet. Each is ticked off by itself once it turns up in your library.
use crate::{covers::Palette, library::{Library, now, say}, words};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

type Res<T> = Result<T, String>;

pub(crate) fn prepare(db: &Connection) -> Res<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS wants(id INTEGER PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, source TEXT NOT NULL, cover TEXT NOT NULL, at INT NOT NULL, got INT)").map_err(say)
}

/// `source` is where you heard it, and `got` the song in your library, once it's there.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
pub struct Want { pub id: i64, pub title: String, pub artist: String, pub album: String, pub source: String, pub cover: String, pub palette: Option<Palette>, pub at: i64, pub got: Option<i64> }

impl Library {
    /// The latest first, and the ones you've got by now last.
    pub fn wants(&self) -> Res<Vec<Want>> {
        let mut l: Vec<Want> = {
            let db = self.db();
            let mut q = db.prepare("SELECT id,title,artist,album,source,cover,at,got FROM wants ORDER BY got IS NOT NULL,at DESC,id DESC").map_err(say)?;
            q.query_map([], |r| Ok(Want { id: r.get(0)?, title: r.get(1)?, artist: r.get(2)?, album: r.get(3)?, source: r.get(4)?, cover: r.get(5)?, palette: None, at: r.get(6)?, got: r.get(7)? })).map_err(say)?.collect::<Result<_, _>>().map_err(say)?
        };
        for w in &mut l { w.palette = self.face(&w.cover).map(|f| f.palette) }
        Ok(l)
    }
    /// Asking for the same song twice does nothing.
    pub fn want(&self, w: &Want) -> Res<Vec<Want>> {
        let cut = |s: &str| s.trim().chars().take(300).collect::<String>();
        let l = self.wants()?;
        if words::key(&w.title).is_empty() { return Err("a song needs a name".into()) }
        if !l.iter().any(|x| words::same(&x.title, &w.title) && (words::same(&x.artist, &w.artist) || words::key(&x.artist) == words::key(&w.artist))) {
            let got = self.own(&w.title, &w.artist, &w.album);
            self.db().execute("INSERT INTO wants(title,artist,album,source,cover,at,got) VALUES(?,?,?,?,?,?,?)", params![cut(&w.title), cut(&w.artist), cut(&w.album), cut(&w.source), w.cover, now(), got]).map_err(say)?;
        }
        self.wants()
    }
    pub fn unwant(&self, ids: &[i64]) -> Res<Vec<Want>> {
        { let db = self.db(); for id in ids { db.execute("DELETE FROM wants WHERE id=?", [id]).map_err(say)?; } }
        self.wants()
    }
    /// Sees whether any of them have turned up, and hands back the ones that have.
    pub fn settle(&self) -> Res<Vec<Want>> {
        // One that's been deleted since is wanted again.
        self.db().execute("UPDATE wants SET got=NULL WHERE got IS NOT NULL AND got NOT IN (SELECT id FROM tracks WHERE gone=0)", []).map_err(say)?;
        let mut out = vec![];
        for mut w in self.wants()?.into_iter().filter(|w| w.got.is_none()) {
            let Some(id) = self.own(&w.title, &w.artist, &w.album) else { continue };
            self.db().execute("UPDATE wants SET got=?2 WHERE id=?1", [w.id, id]).map_err(say)?;
            w.got = Some(id);
            out.push(w);
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, path::Path};

    #[test]
    fn wanted_and_found() {
        let d = crate::tests_dir().join(format!("nocturne-wants-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("music")).unwrap();
        let lib = Library::open(&d.join("data")).unwrap();
        lib.add_folder(d.join("music").to_str().unwrap()).unwrap();
        let w = |t: &str, a: &str| Want { title: t.into(), artist: a.into(), source: "Midnight Mirage FM".into(), ..Default::default() };
        lib.want(&w("Glass & <b>Rain</b>", "Lunaris")).unwrap();
        lib.want(&w("Other", "")).unwrap();
        assert_eq!(lib.want(&w("glass and b rain /b", "LUNARIS")).unwrap().len(), 2);
        assert!(lib.want(&w(" - ", "x")).is_err());
        assert_eq!(lib.wants().unwrap()[0].title, "Other");
        assert!(lib.settle().unwrap().is_empty());
        let song = d.join("music/a.flac");
        fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests-data/tagged.flac"), &song).unwrap();
        lib.scan(|_, _| {}).unwrap();
        let got = lib.settle().unwrap();
        assert_eq!((got.len(), got[0].got), (1, lib.find(&song)));
        assert!(lib.settle().unwrap().is_empty());
        // Gone again, wanted again.
        fs::remove_file(&song).unwrap();
        lib.scan(|_, _| {}).unwrap();
        lib.settle().unwrap();
        assert!(lib.wants().unwrap().iter().all(|w| w.got.is_none()));
        let ids: Vec<_> = lib.wants().unwrap().iter().map(|w| w.id).collect();
        assert!(lib.unwant(&ids).unwrap().is_empty());
        drop(lib);
        fs::remove_dir_all(&d).unwrap();
    }
}
