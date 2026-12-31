//@ from rust-lang/rust 1.99.1 library/std/src/sync/once_lock.rs Apache-2.0/MIT
//@ lines 427-443
pub fn get_or_try_init<F, E>(&self, f: F) -> Result<&T, E>
where
    F: FnOnce() -> Result<T, E>,
{
//@ drop 431-435 comments
    if let Some(value) = self.get() {
        return Ok(value);
    }
    self.initialize(f)?;

//@ drop 441-441 comments
    Ok(unsafe { self.get_unchecked() })
}
//@ lines 562-586
fn initialize<F, E>(&self, f: F) -> Result<(), E>
where
    F: FnOnce() -> Result<T, E>,
{
    let mut res: Result<(), E> = Ok(());
    let slot = &self.value;

//@ drop 569-570 comments
    self.once.call_once_force(|p| {
        match f() {
            Ok(value) => {
                unsafe { (&mut *slot.get()).write(value) };
            }
            Err(e) => {
                res = Err(e);

                // Treat the underlying `Once` as poisoned since we
                // failed to initialize our value.
                p.poison();
            }
        }
    });
    res
}
