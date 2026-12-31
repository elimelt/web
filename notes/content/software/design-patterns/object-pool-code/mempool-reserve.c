//@ from torvalds/linux v7.4 mm/mempool.c GPL-2.0
//@ lines 425-471
static unsigned int mempool_alloc_from_pool(struct mempool *pool, void **elems,
		unsigned int count, unsigned int allocated,
		gfp_t gfp_mask)
{
//@ fold 429-430 Variables
	unsigned long flags;
	unsigned int i;
//@ end
//@ drop 431-431 comments
	spin_lock_irqsave(&pool->lock, flags);
	if (unlikely(pool->curr_nr < count - allocated))
		goto fail;
	while (allocated < count)
		elems[allocated++] = remove_element(pool);
	spin_unlock_irqrestore(&pool->lock, flags);
//@ drop 438-438 comments
//@ fold 439-447 Order the memory accesses, and note the new user for debugging
	/* Paired with rmb in mempool_free(), read comment there. */
	smp_wmb();

	/*
	 * Update the allocation stack trace as this is more useful for
	 * debugging.
	 */
	for (i = 0; i < count; i++)
		kmemleak_update_trace(elems[i]);
//@ end
	return allocated;
//@ drop 449-449 comments
fail:
	if (gfp_mask & __GFP_DIRECT_RECLAIM) {
		DEFINE_WAIT(wait);
//@ drop 453-453 comments
		prepare_to_wait(&pool->wait, &wait, TASK_UNINTERRUPTIBLE);
		spin_unlock_irqrestore(&pool->lock, flags);
//@ drop 456-462 comments
		io_schedule_timeout(5 * HZ);
		finish_wait(&pool->wait, &wait);
//@ fold 465-467 Without permission to sleep, only unlock
	} else {
		/* We must not sleep if __GFP_DIRECT_RECLAIM is not set. */
		spin_unlock_irqrestore(&pool->lock, flags);
//@ end
	}
//@ drop 469-469 comments
	return allocated;
}
