// miss: ns per load when each address comes from the last load, for arrays of several sizes (huge pages).
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <time.h>
int main(void)
{
	for (size_t mb = 1; mb <= 2048; mb = mb == 1 ? 32 : mb * 8) {
		size_t n = mb << 14; size_t *p = aligned_alloc(2 << 20, n * 64); madvise(p, n * 64, MADV_HUGEPAGE);
		for (size_t i = 0; i < n; i++) p[i * 8] = i;
		for (size_t i = n - 1; i; i--) { size_t j = (((size_t)random() << 31) ^ random()) % i, t = p[i * 8]; p[i * 8] = p[j * 8]; p[j * 8] = t; }   // one cycle
		struct timespec a, b; size_t at = 0; enum { N = 5000000 };
		for (int i = 0; i < N; i++) at = p[at * 8];
		clock_gettime(CLOCK_MONOTONIC, &a); for (int i = 0; i < N; i++) at = p[at * 8]; clock_gettime(CLOCK_MONOTONIC, &b);
		printf("{\"mb\":%zu,\"ns\":%.2f,\"end\":%zu}\n", mb, ((b.tv_sec - a.tv_sec) * 1e9 + b.tv_nsec - a.tv_nsec) / N, at & 1);
		free(p);
	}
}
