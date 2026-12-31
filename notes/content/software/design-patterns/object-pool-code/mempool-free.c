//@ from torvalds/linux v7.4 mm/mempool.c GPL-2.0
//@ lines 633-701
unsigned int mempool_free_bulk(struct mempool *pool, void **elems,
		unsigned int count)
{
//@ fold 636-654 Variables and a memory barrier
	unsigned long flags;
	unsigned int freed = 0;
	bool added = false;

	/*
	 * Paired with the wmb in mempool_alloc().  The preceding read is
	 * for @element and the following @pool->curr_nr.  This ensures
	 * that the visible value of @pool->curr_nr is from after the
	 * allocation of @element.  This is necessary for fringe cases
	 * where @element was passed to this task without going through
	 * barriers.
	 *
	 * For example, assume @p is %NULL at the beginning and one task
	 * performs "p = mempool_alloc(...);" while another task is doing
	 * "while (!p) cpu_relax(); mempool_free(p, ...);".  This function
	 * may end up using curr_nr value which is from before allocation
	 * of @p without the following rmb.
	 */
	smp_rmb();
//@ end
//@ drop 655-678 comments
	if (unlikely(READ_ONCE(pool->curr_nr) < pool->min_nr)) {
		spin_lock_irqsave(&pool->lock, flags);
		while (pool->curr_nr < pool->min_nr && freed < count) {
			add_element(pool, elems[freed++]);
			added = true;
		}
		spin_unlock_irqrestore(&pool->lock, flags);
//@ fold 686-695 Handle a pool whose minimum is zero
	} else if (unlikely(pool->min_nr == 0 &&
		     READ_ONCE(pool->curr_nr) == 0)) {
		/* Handle the min_nr = 0 edge case: */
		spin_lock_irqsave(&pool->lock, flags);
		if (likely(pool->curr_nr == 0)) {
			add_element(pool, elems[freed++]);
			added = true;
		}
		spin_unlock_irqrestore(&pool->lock, flags);
	}
//@ end

	if (unlikely(added) && wq_has_sleeper(&pool->wait))
		wake_up(&pool->wait);

	return freed;
}
//@ lines 714-718
void mempool_free(void *element, struct mempool *pool)
{
	if (likely(element) && !mempool_free_bulk(pool, &element, 1))
		pool->free(element, pool->pool_data);
}
