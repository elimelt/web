#include <stddef.h>

double sum(const double *a, size_t n) {
    double s = 0;
    for (size_t i = 0; i < n; i++) s += a[i];
    return s;
}

double sum_any_order(const double *a, size_t n) {
    double s = 0;
#pragma omp simd reduction(+:s)
    for (size_t i = 0; i < n; i++) s += a[i];
    return s;
}
