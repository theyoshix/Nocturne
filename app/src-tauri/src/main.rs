#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // A second copy of this program does the listening for karaoke.
    if nocturne_lib::helped() { return }
    nocturne_lib::run()
}
