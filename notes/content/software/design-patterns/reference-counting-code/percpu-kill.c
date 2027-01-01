//@ from torvalds/linux v7.4 lib/percpu-refcount.c GPL-2.0-only
//@ lines 383-399
void percpu_ref_kill_and_confirm(struct percpu_ref *ref,
				 percpu_ref_func_t *confirm_kill)
{
	unsigned long flags;
//@ drop 387-387 comments
	spin_lock_irqsave(&percpu_ref_switch_lock, flags);
//@ drop 389-389 comments
//@ fold 390-392 Warn about a second call
	WARN_ONCE(percpu_ref_is_dying(ref),
		  "%s called more than once on %ps!", __func__,
		  ref->data->release);
//@ end
//@ drop 393-393 comments
	ref->percpu_count_ptr |= __PERCPU_REF_DEAD;
	__percpu_ref_switch_mode(ref, confirm_kill);
	percpu_ref_put(ref);
//@ drop 397-397 comments
	spin_unlock_irqrestore(&percpu_ref_switch_lock, flags);
}
//@ lines 167-207
static void percpu_ref_switch_to_atomic_rcu(struct rcu_head *rcu)
{
//@ fold 169-175 Variables
	struct percpu_ref_data *data = container_of(rcu,
			struct percpu_ref_data, rcu);
	struct percpu_ref *ref = data->ref;
	unsigned long __percpu *percpu_count = percpu_count_ptr(ref);
	static atomic_t underflows;
	unsigned long count = 0;
	int cpu;
//@ end
//@ drop 176-176 comments
	for_each_possible_cpu(cpu)
		count += *per_cpu_ptr(percpu_count, cpu);
//@ drop 179-179 comments
//@ drop 180-181 debug output
//@ drop 182-194 comments
	atomic_long_add((long)count - PERCPU_COUNT_BIAS, &data->count);
//@ drop 196-196 comments
//@ fold 197-203 Warn if the count is now zero or less
	if (WARN_ONCE(atomic_long_read(&data->count) <= 0,
		      "percpu ref (%ps) <= 0 (%ld) after switching to atomic",
		      data->release, atomic_long_read(&data->count)) &&
	    atomic_inc_return(&underflows) < 4) {
		pr_err("%s(): percpu_ref underflow", __func__);
		mem_dump_obj(data);
	}
//@ end
//@ drop 204-205 comments
	percpu_ref_call_confirm_rcu(rcu);
}
