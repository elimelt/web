// rustc -o /tmp/upgrade upgrade.rs && /tmp/upgrade
use std::sync::Arc;

struct Noisy;
impl Drop for Noisy {
    fn drop(&mut self) {
        println!("value dropped");
    }
}

fn main() {
    let strong = Arc::new(Noisy);
    let weak = Arc::downgrade(&strong);
    println!("before: upgrade gives {}", if weak.upgrade().is_some() { "the value" } else { "None" });
    drop(strong);
    println!("after:  upgrade gives {}", if weak.upgrade().is_some() { "the value" } else { "None" });
}
