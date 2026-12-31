//@ from postgres/postgres REL_18_7 src/backend/storage/buffer/bufmgr.c PostgreSQL
//@ lines 3089-3176
static bool
PinBuffer(BufferDesc *buf, BufferAccessStrategy strategy)
{
//@ fold 3092-3097 Variables and checks
	Buffer		b = BufferDescriptorGetBuffer(buf);
	bool		result;
	PrivateRefCountEntry *ref;

	Assert(!BufferIsLocal(b));
	Assert(ReservedRefCountEntry != NULL);
//@ end
//@ drop 3098-3098 comments
	ref = GetPrivateRefCountEntry(b, true);
//@ drop 3100-3100 comments
	if (ref == NULL)
	{
		uint32		buf_state;
		uint32		old_buf_state;
//@ drop 3105-3105 comments
		ref = NewPrivateRefCountEntry(b);
//@ drop 3107-3107 comments
		old_buf_state = pg_atomic_read_u32(&buf->state);
		for (;;)
		{
//@ fold 3111-3112 Wait if another process has locked the state
			if (old_buf_state & BM_LOCKED)
				old_buf_state = WaitBufHdrUnlocked(buf);
//@ end
//@ drop 3113-3113 comments
			buf_state = old_buf_state;
//@ drop 3115-3116 comments
			buf_state += BUF_REFCOUNT_ONE;
//@ drop 3118-3118 comments
//@ fold 3119-3133 Note the use, for the choice of pages to replace
			if (strategy == NULL)
			{
				/* Default case: increase usagecount unless already max. */
				if (BUF_STATE_GET_USAGECOUNT(buf_state) < BM_MAX_USAGE_COUNT)
					buf_state += BUF_USAGECOUNT_ONE;
			}
			else
			{
				/*
				 * Ring buffers shouldn't evict others from pool.  Thus we
				 * don't make usagecount more than 1.
				 */
				if (BUF_STATE_GET_USAGECOUNT(buf_state) == 0)
					buf_state += BUF_USAGECOUNT_ONE;
			}
//@ end
//@ drop 3134-3134 comments
			if (pg_atomic_compare_exchange_u32(&buf->state, &old_buf_state,
											   buf_state))
			{
				result = (buf_state & BM_VALID) != 0;
//@ drop 3139-3146 comments
//@ drop 3147-3147 an annotation for the memory checker Valgrind
				break;
			}
		}
	}
//@ fold 3152-3170 Otherwise, only check whether the page has been read
	else
	{
		/*
		 * If we previously pinned the buffer, it is likely to be valid, but
		 * it may not be if StartReadBuffers() was called and
		 * WaitReadBuffers() hasn't been called yet.  We'll check by loading
		 * the flags without locking.  This is racy, but it's OK to return
		 * false spuriously: when WaitReadBuffers() calls StartBufferIO(),
		 * it'll see that it's now valid.
		 *
		 * Note: We deliberately avoid a Valgrind client request here.
		 * Individual access methods can optionally superimpose buffer page
		 * client requests on top of our client requests to enforce that
		 * buffers are only accessed while locked (and pinned).  It's possible
		 * that the buffer page is legitimately non-accessible here.  We
		 * cannot meddle with that.
		 */
		result = (pg_atomic_read_u32(&buf->state) & BM_VALID) != 0;
	}
//@ end
//@ drop 3171-3171 comments
	ref->refcount++;
//@ drop 3173-3173 an assertion
	ResourceOwnerRememberBuffer(CurrentResourceOwner, b);
	return result;
}
