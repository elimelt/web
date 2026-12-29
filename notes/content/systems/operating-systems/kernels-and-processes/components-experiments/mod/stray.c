// A driver with one wrong address: it stores eight bytes at the physical
// address given as "phys". Kernel code reaches all of memory by plain pointer.
#include <linux/io.h>
#include <linux/module.h>
static unsigned long phys;
module_param(phys, ulong, 0);
static int __init stray_init(void)
{
	memcpy(__va(phys), "OOPS", 5);
	return 0;
}
module_init(stray_init);
MODULE_LICENSE("GPL");
