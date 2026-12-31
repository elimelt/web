//@ from torvalds/linux v7.4 include/linux/refcount.h GPL-2.0
//@ lines 280-292
static inline
void __refcount_add(int i, refcount_t *r, int *oldp)
{
	int old = atomic_fetch_add_relaxed(i, &r->refs);
//@ drop 284-284 comments
//@ fold 285-286 Hand back the old value, if asked for
	if (oldp)
		*oldp = old;
//@ end
//@ drop 287-287 comments
	if (unlikely(!old))
		refcount_warn_saturate(r, REFCOUNT_ADD_UAF);
	else if (unlikely(old < 0 || old + i < 0))
		refcount_warn_saturate(r, REFCOUNT_ADD_OVF);
}
//@ lines 386-403
static inline __must_check
bool __refcount_sub_and_test(int i, refcount_t *r, int *oldp)
{
	int old = atomic_fetch_sub_release(i, &r->refs);
//@ drop 390-390 comments
//@ fold 391-392 Hand back the old value, if asked for
	if (oldp)
		*oldp = old;
//@ end
//@ drop 393-393 comments
	if (old > 0 && old == i) {
		smp_acquire__after_ctrl_dep();
		return true;
	}
//@ drop 398-398 comments
	if (unlikely(old <= 0 || old - i < 0))
		refcount_warn_saturate(r, REFCOUNT_SUB_UAF);

	return false;
}
