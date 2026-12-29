// The loop of loops.c, four ways by hand: c[i] = a[i] < t ? a[i] + b[i] : a[i] - b[i].
#include "choose.h"
#include <immintrin.h>

// AVX2: 8 lanes. The leftovers go through the scalar loop.
void choose_avx2(int *c, const int *a, const int *b, int t, size_t n) {
  __m256i vt = _mm256_set1_epi32(t);
  size_t i = 0;
  for (; i + 8 <= n; i += 8) {
    __m256i x = _mm256_loadu_si256((const __m256i *)(a + i));
    __m256i y = _mm256_loadu_si256((const __m256i *)(b + i));
    __m256i sum = _mm256_add_epi32(x, y);
    __m256i dif = _mm256_sub_epi32(x, y);
    __m256i less = _mm256_cmpgt_epi32(vt, x);
    _mm256_storeu_si256((__m256i *)(c + i),
                        _mm256_blendv_epi8(dif, sum, less));
  }
  choose(c + i, a + i, b + i, t, n - i);
}

// The same, but look at the mask first and skip a side nobody wants.
void choose_avx2_test(int *c, const int *a, const int *b, int t, size_t n) {
  __m256i vt = _mm256_set1_epi32(t);
  size_t i = 0;
  for (; i + 8 <= n; i += 8) {
    __m256i x = _mm256_loadu_si256((const __m256i *)(a + i));
    __m256i y = _mm256_loadu_si256((const __m256i *)(b + i));
    __m256i less = _mm256_cmpgt_epi32(vt, x), r = x;
    unsigned m = (unsigned)_mm256_movemask_ps(_mm256_castsi256_ps(less));
    if (m != 0xff) r = _mm256_sub_epi32(x, y);
    if (m != 0) r = _mm256_blendv_epi8(r, _mm256_add_epi32(x, y), less);
    _mm256_storeu_si256((__m256i *)(c + i), r);
  }
  choose(c + i, a + i, b + i, t, n - i);
}

// AVX-512: 16 lanes. The last trip masks the lanes past the end.
void choose_avx512(int *c, const int *a, const int *b, int t, size_t n) {
  __m512i vt = _mm512_set1_epi32(t);
  for (size_t i = 0; i < n; i += 16) {
    __mmask16 in = n - i < 16 ? (__mmask16)((1u << (n - i)) - 1) : 0xffff;
    __m512i x = _mm512_maskz_loadu_epi32(in, a + i);
    __m512i y = _mm512_maskz_loadu_epi32(in, b + i);
    __mmask16 less = _mm512_mask_cmplt_epi32_mask(in, x, vt);
    __m512i r = _mm512_sub_epi32(x, y);
    r = _mm512_mask_add_epi32(r, less, x, y);
    _mm512_mask_storeu_epi32(c + i, in, r);
  }
}

void choose_avx512_test(int *c, const int *a, const int *b, int t, size_t n) {
  __m512i vt = _mm512_set1_epi32(t);
  for (size_t i = 0; i < n; i += 16) {
    __mmask16 in = n - i < 16 ? (__mmask16)((1u << (n - i)) - 1) : 0xffff;
    __m512i x = _mm512_maskz_loadu_epi32(in, a + i);
    __m512i y = _mm512_maskz_loadu_epi32(in, b + i), r = x;
    __mmask16 less = _mm512_mask_cmplt_epi32_mask(in, x, vt);
    if (less != in) r = _mm512_sub_epi32(x, y);
    if (less) r = _mm512_mask_add_epi32(r, less, x, y);
    _mm512_mask_storeu_epi32(c + i, in, r);
  }
}
