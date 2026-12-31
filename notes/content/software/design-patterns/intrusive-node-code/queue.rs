//@ from rust-lang/rust 1.99.1 library/std/src/sys/sync/rwlock/queue.rs Apache-2.0/MIT
//@ lines 178-185
struct Node {
    next: AtomicLink,
    prev: AtomicLink,
    tail: AtomicLink,
    write: bool,
    thread: OnceCell<Thread>,
    completed: Atomic<bool>,
}
//@ lines 359-452
fn lock_contended(&self, write: bool) {
    let mut node = Node::new(write);
//@ fold 361-363 Variables
    let mut state = self.state.load(Relaxed);
    let mut count = 0;
    let update_fn = if write { write_lock } else { read_lock };
//@ end
//@ drop 364-364 comments
    loop {
//@ fold 366-383 Try to take the lock, spinning for a short time
        // Optimistically update the state.
        if let Some(next) = update_fn(state) {
            // The lock is available, try locking it.
            match self.state.compare_exchange_weak(state, next, Acquire, Relaxed) {
                Ok(_) => return,
                Err(new) => state = new,
            }
            continue;
        } else if state.addr() & QUEUED == 0 && count < SPIN_COUNT {
            // If the lock is not available and no threads are queued, optimistically spin for a
            // while, using exponential backoff to decrease cache contention.
            for _ in 0..(1 << count) {
                spin_loop();
            }
            state = self.state.load(Relaxed);
            count += 1;
            continue;
        }
//@ end
//@ drop 384-386 comments
        node.prepare();
//@ drop 388-392 comments
        node.next.0 = AtomicPtr::new(state.mask(NODE_MASK).cast());
        node.prev = AtomicLink::new(None);

//@ fold 396-416 Set tail, and compute the new state from the node's address and some flag bits
        // Set the `QUEUED` bit and preserve the `LOCKED` and `DOWNGRADED` bit.
        let mut next = ptr::from_ref(&node)
            .map_addr(|addr| addr | QUEUED | (state.addr() & (DOWNGRADED | LOCKED)))
            as State;

        let mut is_queue_locked = false;
        if state.addr() & QUEUED == 0 {
            // If this is the first node in the queue, set the `tail` field to the node itself
            // to ensure there is a valid `tail` field in the queue (Invariants 1 & 2).
            // This needs to use `set` to avoid invalidating the new pointer.
            node.tail.set(Some(NonNull::from(&node)));
        } else {
            // Otherwise, the tail of the queue is not known.
            node.tail.set(None);

            // Try locking the queue to eagerly add backlinks.
            next = next.map_addr(|addr| addr | QUEUE_LOCKED);

            // Track if we changed the `QUEUE_LOCKED` bit from off to on.
            is_queue_locked = state.addr() & QUEUE_LOCKED == 0;
        }
//@ end
//@ drop 417-419 comments
        if let Err(new) = self.state.compare_exchange_weak(state, next, AcqRel, Relaxed) {
            // The state has changed, just try again.
            state = new;
            continue;
        }
//@ drop 425-428 comments
        let guard = PanicGuard;
//@ drop 430-430 comments
//@ fold 431-437 If no other thread is at work on the queue, fill in the backward links, and wake threads if the lock is free
        // If the current thread locked the queue, unlock it to eagerly adding backlinks.
        if is_queue_locked {
            // SAFETY: This thread set the `QUEUE_LOCKED` bit above.
            unsafe {
                self.unlock_queue(next);
            }
        }
//@ end
//@ drop 438-440 comments
        unsafe {
            node.wait();
        }
//@ drop 444-445 comments
        mem::forget(guard);
//@ drop 447-447 comments
//@ fold 448-450 Read the state again
        // Reload the state and try again.
        state = self.state.load(Relaxed);
        count = 0;
//@ end
    }
}
