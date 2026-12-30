/* How long one touch of a swapped page takes. latency MODE PAGES FILE SEED [FORCE_EMPTY]
 * Fills PAGES pages from FILE, has the kernel page them out with
 * MADV_PAGEOUT, then reads them in random order and times each read.
 * A written page stays in the swap cache until it is reclaimed once more, so
 * the control group this runs in is emptied before the clock starts.
 * mode: gone = fresh zero page (control), swap = paged out, warm = in memory */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
static long ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000000000l + t.tv_nsec; }
static int cmp(const void *a, const void *b) { long x = *(long *)a, y = *(long *)b; return x < y ? -1 : x > y; }
int main(int c, char **v)
{
        long n = atol(v[2]), *t = malloc(n * 8); int *o = malloc(n * 4);
        srand(atoi(v[4]));
        char *a = mmap(0, n * 4096, 3, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        madvise(a, n * 4096, MADV_NOHUGEPAGE);
        int fd = open(v[3], O_RDONLY);
        if (strcmp(v[1], "gone")) for (long i = 0; i < n; i++) pread(fd, a + i * 4096, 4096, (i % 4096) * 4096);
        if (!strcmp(v[1], "swap")) {
                madvise(a, n * 4096, MADV_PAGEOUT); usleep(300000);
                int g = open(v[5], O_WRONLY); write(g, "0", 1); close(g); usleep(100000);
        }
        unsigned char *in = malloc(n); mincore(a, n * 4096, in);
        long still = 0; for (long i = 0; i < n; i++) { still += in[i] & 1; o[i] = i; }
        for (long i = n - 1; i > 0; i--) { long j = rand() % (i + 1); int x = o[i]; o[i] = o[j]; o[j] = x; }
        volatile char s = 0;
        for (long i = 0; i < n; i++) { long t0 = ns(); s += a[o[i] * 4096l]; t[i] = ns() - t0; }
        qsort(t, n, 8, cmp);
        double sum = 0; for (long i = 0; i < n; i++) sum += t[i];
        printf("%s pages=%ld in_memory_before=%ld p10=%ld p50=%ld p90=%ld p99=%ld mean=%.0f ns\n", v[1], n, still, t[n / 10], t[n / 2], t[n * 9 / 10], t[n * 99 / 100], sum / n);
        return 0;
}
