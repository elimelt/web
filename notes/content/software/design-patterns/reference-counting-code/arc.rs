//@ from rust-lang/rust 1.99.1 library/alloc/src/sync.rs Apache-2.0/MIT
//@ lines 393-406
struct ArcInner<T: ?Sized> {
    strong: Atomic<usize>,
//@ drop 395-402 comments
    weak: Atomic<usize>,
//@ drop 404-404 comments
    data: T,
}
//@ lines 2405-2439
fn clone(&self) -> Arc<T, A> {
//@ drop 2406-2416 comments
    let old_size = self.inner().strong.fetch_add(1, Relaxed);
//@ drop 2418-2433 comments
    if old_size > MAX_REFCOUNT {
        abort();
    }
//@ drop 2437-2437 comments
    unsafe { Self::from_inner_in(self.ptr, self.alloc.clone()) }
}
//@ lines 2864-2913
fn drop(&mut self) {
//@ drop 2865-2867 comments
    if self.inner().strong.fetch_sub(1, Release) != 1 {
        return;
    }
//@ drop 2871-2899 comments
    acquire!(self.inner().strong);
//@ drop 2901-2901 comments
//@ fold 2902-2908 In debug builds, check for the shared empty slice
    // Make sure we aren't trying to "drop" the shared static for empty slices
    // used by Default::default.
    debug_assert!(
        !ptr::addr_eq(self.ptr.as_ptr(), &STATIC_INNER_SLICE.inner),
        "Arcs backed by a static should never reach a strong count of 0. \
        Likely decrement_strong_count or from_raw were called too many times.",
    );
//@ end
//@ drop 2909-2909 comments
    unsafe {
        self.drop_slow();
    }
}
//@ lines 2138-2150
unsafe fn drop_slow(&mut self) {
//@ drop 2139-2143 comments
    let _weak = Weak { ptr: self.ptr, alloc: &self.alloc };
//@ drop 2145-2148 comments
    unsafe { ptr::drop_in_place(&mut (*self.ptr.as_ptr()).data) };
}
