//@ from torvalds/linux v7.4 include/linux/types.h GPL-2.0
//@ lines 206-208
struct list_head {
	struct list_head *next, *prev;
};
