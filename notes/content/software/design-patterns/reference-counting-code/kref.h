//@ from torvalds/linux v7.4 include/linux/kref.h GPL-2.0-only
//@ lines 19-21
struct kref {
	refcount_t refcount;
};
//@ lines 29-32
static inline void kref_init(struct kref *kref)
{
	refcount_set(&kref->refcount, 1);
}
//@ lines 43-46
static inline void kref_get(struct kref *kref)
{
	refcount_inc(&kref->refcount);
}
//@ lines 62-69
static inline int kref_put(struct kref *kref, void (*release)(struct kref *kref))
{
	if (refcount_dec_and_test(&kref->refcount)) {
		release(kref);
		return 1;
	}
	return 0;
}
