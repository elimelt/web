// gcc -O2 -fopenmp first_touch.c && OMP_PROC_BIND=true ./a.out
// Counts which thread takes the page faults of an array. Linux puts a page on
// the node of the CPU that takes its first fault. Works on any machine: with
// one node there is nothing to gain, and the count is the same.
#define _GNU_SOURCE
#include <omp.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/resource.h>

void fill(double *a, long n, int parallel) {
    #pragma omp parallel for schedule(static) if (parallel)
    for (long i = 0; i < n; i++)
        a[i] = 1.0;
}

double sum(const double *a, long n) {
    double s = 0;
    #pragma omp parallel for schedule(static) reduction(+:s)
    for (long i = 0; i < n; i++)
        s += a[i];
    return s;
}

static void faults(long *count, int sign) {
    #pragma omp parallel
    {
        struct rusage u;
        getrusage(RUSAGE_THREAD, &u);
        count[omp_get_thread_num()] += sign * u.ru_minflt;
    }
}

int main(void) {
    long n = 32L << 20;  // 256 MiB of doubles: 65,536 pages of 4 KiB
    int wrong = 0;
    omp_set_num_threads(4);
    for (int parallel = 0; parallel < 2; parallel++) {
        long count[4] = {0};
        double *a = mmap(NULL, n * sizeof *a, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        if (a == MAP_FAILED) return 1;
        madvise(a, n * sizeof *a, MADV_NOHUGEPAGE);
        faults(count, -1);
        fill(a, n, parallel);
        faults(count, 1);
        double s = sum(a, n);
        wrong |= s != (double)n;
        printf("parallel=%d  faults per thread: %ld %ld %ld %ld  sum %.0f\n", parallel, count[0], count[1], count[2], count[3], s);
        munmap(a, n * sizeof *a);
    }
    return wrong;
}
