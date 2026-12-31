//@ from torvalds/linux v7.4 kernel/notifier.c GPL-2.0-only
//@ lines 18-38
static int notifier_chain_register(struct notifier_block **nl,
				   struct notifier_block *n,
				   bool unique_priority)
{
	while ((*nl) != NULL) {
//@ fold 23-27 Refuse to register the same block twice
		if (unlikely((*nl) == n)) {
			WARN(1, "notifier callback %ps already registered",
			     n->notifier_call);
			return -EEXIST;
		}
//@ end
		if (n->priority > (*nl)->priority)
			break;
//@ fold 30-31 Refuse a second block of the same priority, if the chain asks for that
		if (n->priority == (*nl)->priority && unique_priority)
			return -EBUSY;
//@ end
		nl = &((*nl)->next);
	}
	n->next = *nl;
	rcu_assign_pointer(*nl, n);
	trace_notifier_register((void *)n->notifier_call);
	return 0;
}
//@ lines 66-97
static int notifier_call_chain(struct notifier_block **nl,
			       unsigned long val, void *v,
			       int nr_to_call, int *nr_calls)
{
	int ret = NOTIFY_DONE;
	struct notifier_block *nb, *next_nb;

	nb = rcu_dereference_raw(*nl);

	while (nb && nr_to_call) {
		next_nb = rcu_dereference_raw(nb->next);

//@ fold 78-85 Debugging check and trace
#ifdef CONFIG_DEBUG_NOTIFIERS
		if (unlikely(!func_ptr_is_kernel_text(nb->notifier_call))) {
			WARN(1, "Invalid notifier called!");
			nb = next_nb;
			continue;
		}
#endif
		trace_notifier_run((void *)nb->notifier_call);
//@ end
		ret = nb->notifier_call(nb, val, v);

//@ fold 88-90 Count the calls
		if (nr_calls)
			(*nr_calls)++;

//@ end
		if (ret & NOTIFY_STOP_MASK)
			break;
		nb = next_nb;
		nr_to_call--;
	}
	return ret;
}
