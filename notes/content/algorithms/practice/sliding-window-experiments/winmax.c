/* Window maximum over the byte values of a real text, three ways.
 *
 *   naive  scans all k elements of every window: (n-k+1)(k-1) comparisons
 *   deque  monotonic deque of indices: amortized O(1) per element
 *   vhgw   van Herk / Gil-Werman: prefix and suffix maxima of blocks of k,
 *          about 3 comparisons per element whatever k is
 *
 * Build and run (input = the concatenated CPython stdlib, see corpus.py):
 *   gcc -O2 -o winmax winmax.c
 *   python3 -c "import corpus,sys; sys.stdout.buffer.write(corpus.load('code').encode('latin-1'))" > code.txt
 *   ./winmax code.txt 1048576 5 > results-winmax-c.txt
 * Prints one line per (k, method, run): k method seconds checksum.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static double now(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return ts.tv_sec + ts.tv_nsec * 1e-9;
}

static void naive(const int32_t *a, long n, long k, int32_t *out) {
    for (long i = 0; i + k <= n; i++) {
        int32_t m = a[i];
        for (long j = i + 1; j < i + k; j++)
            if (a[j] > m) m = a[j];
        out[i] = m;
    }
}

static void deque_max(const int32_t *a, long n, long k, int32_t *out, long *dq) {
    long head = 0, tail = 0; /* dq[head..tail) holds indices, values decreasing */
    for (long i = 0; i < n; i++) {
        while (tail > head && a[dq[tail - 1]] <= a[i]) tail--;
        dq[tail++] = i;
        if (dq[head] == i - k) head++;
        if (i >= k - 1) out[i - k + 1] = a[dq[head]];
    }
}

static void vhgw(const int32_t *a, long n, long k, int32_t *out, int32_t *g, int32_t *h) {
    /* g: running max from the start of each block; h: from the end of each block */
    for (long i = 0; i < n; i++)
        g[i] = (i % k == 0) ? a[i] : (a[i] > g[i - 1] ? a[i] : g[i - 1]);
    for (long i = n - 1; i >= 0; i--)
        h[i] = (i == n - 1 || (i + 1) % k == 0) ? a[i] : (a[i] > h[i + 1] ? a[i] : h[i + 1]);
    for (long i = 0; i + k <= n; i++) {
        int32_t x = h[i], y = g[i + k - 1];
        out[i] = x > y ? x : y;
    }
}

int main(int argc, char **argv) {
    if (argc < 4) { fprintf(stderr, "usage: winmax file n runs\n"); return 1; }
    long n = atol(argv[2]);
    int runs = atoi(argv[3]);
    FILE *f = fopen(argv[1], "rb");
    if (!f) { perror("open"); return 1; }
    unsigned char *buf = malloc(n);
    if ((long)fread(buf, 1, n, f) != n) { fprintf(stderr, "short read\n"); return 1; }
    fclose(f);
    int32_t *a = malloc(n * sizeof *a), *out = malloc(n * sizeof *out), *ref = malloc(n * sizeof *ref);
    int32_t *g = malloc(n * sizeof *g), *h = malloc(n * sizeof *h);
    long *dq = malloc(n * sizeof *dq);
    for (long i = 0; i < n; i++) a[i] = buf[i];
    for (long k = 1; k <= 16384; k *= 2) {
        long m = n - k + 1;
        deque_max(a, n, k, ref, dq);
        for (int method = 0; method < 3; method++) {
            const char *name = method == 0 ? "naive" : method == 1 ? "deque" : "vhgw";
            for (int r = -1; r < runs; r++) { /* r = -1 is an untimed warmup */
                memset(out, 0, m * sizeof *out);
                double t0 = now();
                if (method == 0) naive(a, n, k, out);
                else if (method == 1) deque_max(a, n, k, out, dq);
                else vhgw(a, n, k, out, g, h);
                double t = now() - t0;
                if (memcmp(out, ref, m * sizeof *out)) { fprintf(stderr, "mismatch k=%ld %s\n", k, name); return 1; }
                long sum = 0;
                for (long i = 0; i < m; i++) sum += out[i];
                if (r >= 0) printf("%ld %s %.6f %ld\n", k, name, t, sum);
            }
        }
        fflush(stdout);
    }
    return 0;
}
