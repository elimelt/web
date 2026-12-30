// The loop of the prefetch note with and without its extra line, and a check
// that the line changes no result.
//   gcc -O2 -Wall -Wextra gather.c -o gather && ./gather
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static uint64_t mix(uint64_t x, int rounds) {
    for (int r = 0; r < rounds; r++)
        x = (x ^ (x >> 31)) * 0x9e3779b97f4a7c15;
    return x;
}

uint64_t gather(const uint64_t *a, const uint32_t *idx,
                size_t n, int rounds) {
    uint64_t sum = 0;
    for (size_t i = 0; i < n; i++)
        sum += mix(a[idx[i]], rounds);
    return sum;
}

// idx needs `ahead` more entries than n.
uint64_t gather_ahead(const uint64_t *a, const uint32_t *idx,
                      size_t n, int rounds, size_t ahead) {
    uint64_t sum = 0;
    for (size_t i = 0; i < n; i++) {
        __builtin_prefetch(&a[idx[i + ahead]]);
        sum += mix(a[idx[i]], rounds);
    }
    return sum;
}

int main(void) {
    enum { SIZE = 1 << 20, N = 100000, SPARE = 64 };
    uint64_t *a = malloc(SIZE * sizeof *a);
    uint32_t *idx = malloc((N + SPARE) * sizeof *idx);
    if (!a || !idx) return 1;
    for (uint32_t i = 0; i < SIZE; i++) a[i] = mix(i + 1, 3);
    for (uint32_t i = 0; i < N + SPARE; i++)
        idx[i] = (uint32_t)(mix(i + 1, 2) >> 44);
    for (int rounds = 0; rounds <= 64; rounds += 16)
        for (size_t ahead = 1; ahead <= SPARE; ahead *= 2)
            if (gather(a, idx, N, rounds) !=
                gather_ahead(a, idx, N, rounds, ahead))
                return puts("the sums differ"), 1;
    free(a);
    free(idx);
    puts("same sums");
}
