//@ from torvalds/linux v7.4 include/linux/workqueue_types.h GPL-2.0
//@ lines 13-13
typedef void (*work_func_t)(struct work_struct *work);
//@ lines 16-23
struct work_struct {
	atomic_long_t data;
	struct list_head entry;
	work_func_t func;
//@ drop 20-22 a field of the lock checker
};
