#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef uint64_t v4 __attribute__((vector_size(32)));

static v4 load(const uint64_t *p) {
    v4 v;
    memcpy(&v, p, sizeof v);
    return v;
}

uint64_t four_sums(const uint64_t *a, size_t n) {
    v4 s0 = {0}, s1 = {0}, s2 = {0}, s3 = {0};
    size_t i = 0;
    for (; i + 16 <= n; i += 16) {
        s0 += load(a + i);
        s1 += load(a + i + 4);
        s2 += load(a + i + 8);
        s3 += load(a + i + 12);
    }
    s0 += s1 + s2 + s3;
    uint64_t s = s0[0] + s0[1] + s0[2] + s0[3];
    // the last n % 16
    for (; i < n; i++) s += a[i];
    return s;
}
