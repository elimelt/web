//@ from torvalds/linux v7.4 drivers/dma-buf/dma-fence-array.c GPL-2.0-only
//@ lines 55-101
static void dma_fence_array_cb_func(struct dma_fence *f,
				    struct dma_fence_cb *cb)
{
	struct dma_fence_array_cb *array_cb =
		container_of(cb, struct dma_fence_array_cb, cb);
	struct dma_fence_array *array = array_cb->array;
//@ drop 61-61 comments
	dma_fence_array_set_pending_error(array, f->error);
//@ drop 63-63 comments
	if (atomic_dec_and_test(&array->num_pending))
		irq_work_queue(&array->work);
	else
		dma_fence_put(&array->base);
}

static bool dma_fence_array_enable_signaling(struct dma_fence *fence)
{
	struct dma_fence_array *array = to_dma_fence_array(fence);
	struct dma_fence_array_cb *cb = array->callbacks;
	unsigned i;
//@ drop 75-75 comments
	for (i = 0; i < array->num_fences; ++i) {
		cb[i].array = array;
//@ drop 78-85 comments
		dma_fence_get(&array->base);
		if (dma_fence_add_callback(array->fences[i], &cb[i].cb,
					   dma_fence_array_cb_func)) {
//@ fold 89-96 The member has already completed: count it now
			int error = array->fences[i]->error;

			dma_fence_array_set_pending_error(array, error);
			dma_fence_put(&array->base);
			if (atomic_dec_and_test(&array->num_pending)) {
				dma_fence_array_clear_pending_error(array);
				return false;
			}
//@ end
		}
	}
//@ drop 99-99 comments
	return true;
}
