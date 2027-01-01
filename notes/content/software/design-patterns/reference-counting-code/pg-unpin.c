//@ from postgres/postgres REL_18_7 src/backend/storage/buffer/bufmgr.c PostgreSQL
//@ lines 3290-3347
static void
UnpinBufferNoOwner(BufferDesc *buf)
{
//@ fold 3293-3296 Variables and a check
	PrivateRefCountEntry *ref;
	Buffer		b = BufferDescriptorGetBuffer(buf);

	Assert(!BufferIsLocal(b));
//@ end
//@ drop 3297-3298 comments
	ref = GetPrivateRefCountEntry(b, false);
//@ drop 3300-3301 assertions
	ref->refcount--;
	if (ref->refcount == 0)
	{
//@ fold 3305-3318 Variables, and checks for debugging
		uint32		buf_state;
		uint32		old_buf_state;

		/*
		 * Mark buffer non-accessible to Valgrind.
		 *
		 * Note that the buffer may have already been marked non-accessible
		 * within access method code that enforces that buffers are only
		 * accessed while a buffer lock is held.
		 */
		VALGRIND_MAKE_MEM_NOACCESS(BufHdrGetBlock(buf), BLCKSZ);

		/* I'd better not still hold the buffer content lock */
		Assert(!LWLockHeldByMe(BufferDescriptorGetContentLock(buf)));
//@ end
//@ drop 3319-3325 comments
//@ fold 3326-3339 Subtract one from the shared count, in the same kind of loop
		old_buf_state = pg_atomic_read_u32(&buf->state);
		for (;;)
		{
			if (old_buf_state & BM_LOCKED)
				old_buf_state = WaitBufHdrUnlocked(buf);

			buf_state = old_buf_state;

			buf_state -= BUF_REFCOUNT_ONE;

			if (pg_atomic_compare_exchange_u32(&buf->state, &old_buf_state,
											   buf_state))
				break;
		}
//@ end
//@ drop 3340-3341 comments
//@ fold 3342-3343 Wake a process that waits for the other pins to go
		if (buf_state & BM_PIN_COUNT_WAITER)
			WakePinCountWaiter(buf);
//@ end
//@ drop 3344-3344 comments
		ForgetPrivateRefCountEntry(ref);
	}
}
