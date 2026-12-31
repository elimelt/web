//@ from torvalds/linux v7.4 mm/mempool.c GPL-2.0
//@ lines 500-539
int mempool_alloc_bulk_noprof(struct mempool *pool, void **elems,
		unsigned int count)
{
//@ fold 503-505 Prepare two sets of flags, first without waiting and then with it
	gfp_t gfp_mask = GFP_KERNEL;
	gfp_t gfp_temp = mempool_adjust_gfp(&gfp_mask);
	unsigned int allocated = 0;
//@ end
//@ drop 506-509 debug checks
//@ drop 510-513 comments
//@ fold 514-518 For tests, pretend that the allocation failed
	if (should_fail_ex(&fail_mempool_alloc_bulk, 1, FAULT_NOWARN)) {
		pr_info("forcing mempool usage for %pS\n",
				(void *)_RET_IP_);
		goto use_pool;
	}
//@ end
//@ drop 519-519 comments
repeat_alloc:
//@ drop 521-524 comments
	while (allocated < count) {
		elems[allocated] = pool->alloc(gfp_temp, pool->pool_data);
		if (unlikely(!elems[allocated]))
			goto use_pool;
		allocated++;
	}
//@ drop 531-531 comments
	return 0;

use_pool:
	allocated = mempool_alloc_from_pool(pool, elems, count, allocated,
			gfp_temp);
	gfp_temp = gfp_mask;
	goto repeat_alloc;
}
