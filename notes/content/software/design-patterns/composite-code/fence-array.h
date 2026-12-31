//@ from torvalds/linux v7.4 include/linux/dma-fence-array.h GPL-2.0-only
//@ lines 37-47
struct dma_fence_array {
	struct dma_fence base;

	unsigned num_fences;
	atomic_t num_pending;
	struct dma_fence **fences;

	struct irq_work work;

	struct dma_fence_array_cb callbacks[] __counted_by(num_fences);
};
