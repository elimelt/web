// What leaving the virtual machine costs: CPUID always traps to the
// hypervisor, a clock read never does. Prints nanoseconds, median of 2001.
#define _GNU_SOURCE
#include <cpuid.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static long ns(void)
{
	struct timespec t;
	clock_gettime(CLOCK_MONOTONIC, &t);
	return t.tv_sec * 1000000000l + t.tv_nsec;
}
static int cmp(const void *a, const void *b)
{
	return (*(long *)a > *(long *)b) - (*(long *)a < *(long *)b);
}

int main(void)
{
	static long with[2001], without[2001];
	unsigned a, b, c, d;
	for (int i = 0; i < 2001; i++) {
		long t = ns();
		__cpuid(0, a, b, c, d);
		with[i] = ns() - t;
		t = ns();
		without[i] = ns() - t;
	}
	qsort(with, 2001, sizeof(long), cmp);
	qsort(without, 2001, sizeof(long), cmp);
	printf("{\"cpuid\":{\"p10\":%ld,\"p50\":%ld,\"p90\":%ld},\"clock\":%ld}\n",
	       with[200], with[1000], with[1800], without[1000]);
	return 0;
}
