//@ from torvalds/linux v7.4 include/linux/percpu-refcount.h GPL-2.0
//@ lines 198-210
static inline void percpu_ref_get_many(struct percpu_ref *ref, unsigned long nr)
{
	unsigned long __percpu *percpu_count;
//@ drop 201-201 comments
	rcu_read_lock();
//@ drop 203-203 comments
	if (__ref_is_percpu(ref, &percpu_count))
		this_cpu_add(*percpu_count, nr);
	else
		atomic_long_add(nr, &ref->data->count);
//@ drop 208-208 comments
	rcu_read_unlock();
}
//@ lines 327-339
static inline void percpu_ref_put_many(struct percpu_ref *ref, unsigned long nr)
{
	unsigned long __percpu *percpu_count;
//@ drop 330-330 comments
	rcu_read_lock();
//@ drop 332-332 comments
	if (__ref_is_percpu(ref, &percpu_count))
		this_cpu_sub(*percpu_count, nr);
	else if (unlikely(atomic_long_sub_and_test(nr, &ref->data->count)))
		ref->data->release(ref);
//@ drop 337-337 comments
	rcu_read_unlock();
}
