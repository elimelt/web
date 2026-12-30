// The same bug as over.c, in safe Rust.
struct User { name: [u8; 16], role: i32 }

#[inline(never)]
fn handle(copy: bool, n: usize, input: &[u8]) {
    let mut u = User { name: [0; 16], role: 0 };
    if copy {
        u.name[..n].copy_from_slice(&input[..n]);
    } else {
        u.name[n] = b'A';
    }
    std::hint::black_box(&u);
    println!("role={}", u.role);
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let input = [b'A'; 256];
    handle(a[1] == "copy", a[2].parse().unwrap(), &input);
    println!("done");
}
