// stale.c in safe Rust. rustc refuses it.
struct User { name: [u8; 16], role: i32 }

fn main() {
    let mut old = Box::new(User { name: [0; 16], role: 0 });
    let stale = &mut old.role;
    drop(old);
    let now = Box::new(User { name: [0; 16], role: 0 });
    *stale = 1;
    println!("{} {}", now.role, now.name[0]);
}
