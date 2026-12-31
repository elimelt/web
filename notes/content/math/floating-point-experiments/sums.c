/* Ten million 32-bit floats added in several ways. run_sums.sh builds and runs it. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

float plain(const float *a, long n) {
    float s = 0;
    for (long i = 0; i < n; i++) s += a[i];
    return s;
}

float kahan(const float *a, long n) {
    float s = 0, c = 0;
    for (long i = 0; i < n; i++) {
        float y = a[i] - c;
        float t = s + y;
        c = (t - s) - y;
        s = t;
    }
    return s;
}

float halves(const float *a, long n) {
    return n == 1 ? a[0] : halves(a, n / 2) + halves(a + n / 2, n - n / 2);
}

/* What k threads compute when each adds one stretch. */
float parts(const float *a, long n, int k) {
    float s = 0;
    for (int i = 0; i < k; i++) s += plain(a + n * i / k, n * (i + 1) / k - n * i / k);
    return s;
}

int is_nan(float x) { return isnan(x); }

int main(void) {
    long n = 10000000;
    float *a = malloc(n * sizeof *a);
    for (long i = 0; i < n; i++) a[i] = 0.1f;
    printf("0.1f     plain %.8g  kahan %.8g  halves %.8g\n", plain(a, n), kahan(a, n), halves(a, n));

    /* Random multiples of 2^-24 in [0, 1); as whole numbers their sum is exact. */
    unsigned long long r = 1, whole = 0;
    for (long i = 0; i < n; i++) {
        r = r * 6364136223846793005ULL + 1442695040888963407ULL;
        whole += r >> 40;
        a[i] = (r >> 40) * 0x1p-24f;
    }
    printf("random   exact %.9g  kahan %.8g  halves %.8g  parts", whole * 0x1p-24, kahan(a, n), halves(a, n));
    for (int k = 1; k <= 16; k *= 2) printf("  %d: %.8g", k, parts(a, n, k));

    volatile float zero = 0, tiny = 1e-38f;
    volatile float eighth = tiny / 8;
    printf("\nspecial  isnan(0/0) %d  1e-38f/8 %g\n", is_nan(zero / zero), eighth);
    return 0;
}
