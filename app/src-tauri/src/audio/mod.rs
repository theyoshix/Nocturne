//! Sound. `engine` decides what to play and decodes it ahead of time, `output` hands it to Windows, and a short queue sits between them.
//! `dsp` shapes the sound on its way out. `live` is for stations, which come over the network and never end. `stretch` is for podcasts,
//! which can be played faster or slower. `ears` works out what a song is like from how it sounds, and `voice` finds the singing in it, roughly,
//! while `choir` has a model do that properly.
//! `blend` mixes one song into the next on the beat.
//! `pulse` finds the beats of stations just before they're heard.
pub mod blend;
pub mod choir;
pub mod decode;
pub mod dsp;
pub mod ears;
pub mod engine;
pub mod format;
pub mod live;
pub mod output;
pub mod pulse;
pub mod stretch;
pub mod voice;
#[cfg(test)]
mod tests;
