// call: ns for a system call that does nothing, the median of 9 rounds of 300,000.
#include <stdio.h>
#include <stdlib.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
static int less(const void *a, const void *b) { return *(double *)a > *(double *)b ? 1 : -1; }
int main(void)
{
	double t[9];
	for (int k = 0; k < 9; k++) {
		struct timespec a, b; enum { N = 300000 };
		clock_gettime(CLOCK_MONOTONIC, &a); for (int i = 0; i < N; i++) syscall(SYS_getppid); clock_gettime(CLOCK_MONOTONIC, &b);
		t[k] = ((b.tv_sec - a.tv_sec) * 1e9 + b.tv_nsec - a.tv_nsec) / N;
	}
	qsort(t, 9, sizeof *t, less); printf("{\"exit\":\"empty_call\",\"ns\":%.1f}\n", t[4]);
}
