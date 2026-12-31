//@ from rust-lang/rust 1.99.1 library/std/src/sys/random/unix_legacy.rs Apache-2.0/MIT
//@ lines 13-20
static DEVICE: OnceLock<File> = OnceLock::new();

pub fn fill_bytes(bytes: &mut [u8]) {
    DEVICE
        .get_or_try_init(|| File::open("/dev/urandom"))
        .and_then(|mut dev| dev.read_exact(bytes))
        .expect("failed to generate random data");
}
