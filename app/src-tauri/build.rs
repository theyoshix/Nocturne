fn main() {
    // The official WavPack reader, in C. Files that only write aren't included.
    let c = |n: &str| format!("vendor/wavpack/src/{n}.c");
    cc::Build::new()
        .files(["common_utils", "decorr_utils", "entropy_utils", "open_filename", "open_legacy", "open_raw", "open_utils", "read_words", "tag_utils", "tags", "unpack", "unpack3", "unpack3_open", "unpack3_seek", "unpack_dsd", "unpack_floats", "unpack_seek", "unpack_utils"].map(c))
        .include("vendor/wavpack/include")
        .define("ENABLE_DSD", None)
        .define("ENABLE_LEGACY", None)
        .define("_CRT_SECURE_NO_WARNINGS", None)
        .define("_CRT_NONSTDC_NO_WARNINGS", None)
        .opt_level(2)
        .warnings(false)
        .compile("wavpack");
    println!("cargo:rerun-if-changed=vendor/wavpack");
    // Tauri doesn't look whether the icon has changed, and would leave the old one in the program.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build()
}
