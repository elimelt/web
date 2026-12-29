#include <stddef.h>
typedef void loop_fn(int *c, const int *a, const int *b, int t, size_t n);
loop_fn choose, choose_avx2, choose_avx2_test, choose_avx512, choose_avx512_test;
