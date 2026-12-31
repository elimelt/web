//@ from torvalds/linux v7.4 init/main.c GPL-2.0-only
//@ lines 240-247
static int __init quiet_kernel(char *str)
{
	console_loglevel = CONSOLE_LOGLEVEL_QUIET;
	return 0;
}
//@ drop 245-246 a similar parameter
early_param("quiet", quiet_kernel);
//@ lines 806-819
static int __init do_early_param(char *param, char *val,
				 const char *unused, void *arg)
{
	const struct obs_kernel_param *p;
//@ drop 810-810 comments
	for (p = __setup_start; p < __setup_end; p++) {
		if (p->early && parameq(param, p->str)) {
			if (p->setup_func(val) != 0)
				pr_warn("Malformed early option '%s'\n", param);
		}
	}
//@ drop 817-817 comments
	return 0;
}
