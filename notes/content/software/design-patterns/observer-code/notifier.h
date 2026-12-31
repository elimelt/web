//@ from torvalds/linux v7.4 include/linux/notifier.h GPL-2.0
//@ lines 52-59
typedef	int (*notifier_fn_t)(struct notifier_block *nb,
			unsigned long action, void *data);

struct notifier_block {
	notifier_fn_t notifier_call;
	struct notifier_block __rcu *next;
	int priority;
};
