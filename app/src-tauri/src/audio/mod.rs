//! Sound. `engine` decides what to play and decodes it ahead of time, `output` hands it to Windows, and a short queue sits between them.
//! `dsp` shapes the sound on its way out. `live` is for stations, which come over the network and never end. `stretch` is for podcasts,
//! which can be played faster or slower.
pub mod decode;
pub mod dsp;
pub mod engine;
pub mod format;
pub mod live;
pub mod output;
pub mod stretch;
#[cfg(test)]
mod tests;
