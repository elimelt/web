//@ from torvalds/linux v7.4 include/linux/init.h GPL-2.0
//@ lines 318-324
struct obs_kernel_param {
	const char *str;
	int (*setup_func)(char *);
	int early;
};
//@ drop 323-323 comments
extern const struct obs_kernel_param __setup_start[], __setup_end[];
//@ lines 332-338
#define __setup_param(str, unique_id, fn, early)			\
	static const char __setup_str_##unique_id[] __initconst		\
		__aligned(1) = str; 					\
	static struct obs_kernel_param __setup_##unique_id		\
		__used __section(".init.setup")				\
		__aligned(__alignof__(struct obs_kernel_param))		\
		= { __setup_str_##unique_id, fn, early }
//@ lines 354-355
#define early_param(str, fn)						\
	__setup_param(str, fn, fn, 1)
