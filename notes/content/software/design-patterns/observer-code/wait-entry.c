//@ from torvalds/linux v7.4 include/linux/wait.h GPL-2.0
//@ lines 29-34
struct wait_queue_entry {
	unsigned int		flags;
	void			*private;
	wait_queue_func_t	func;
	struct list_head	entry;
};
