// What the first two patches were after, on a current machine.
// Medians of 2,001 samples of 1,000 calls each, in ns per call.
#include <immintrin.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <cpuid.h>
enum { SAMPLES = 2001, CALLS = 1000, SIZE = 4096 };
static char page[SIZE] __attribute__((aligned(4096)));
static char area[16384] __attribute__((aligned(64)));

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}
static int cmp(const void *a, const void *b) {
  double x = *(double *)a, y = *(double *)b;
  return (x > y) - (x < y);
}
#define TIME(name, code) do { \
    static double s[SAMPLES]; \
    for (int i = 0; i < SAMPLES; i++) { \
      double t = now(); \
      for (int j = 0; j < CALLS; j++) { code; } \
      s[i] = (now() - t) / CALLS; \
    } \
    qsort(s, SAMPLES, sizeof *s, cmp); \
    printf("{\"what\":\"%s\",\"p50\":%.2f,\"p10\":%.2f,\"p90\":%.2f}\n", \
           name, s[SAMPLES / 2], s[SAMPLES / 10], s[SAMPLES * 9 / 10]); \
  } while (0)

static void zero(int width) {
  char *p = page;
  long n = SIZE;
  if (width == 4)
    __asm__ volatile("xor %%eax,%%eax\n1: movl %%eax,(%0)\n add $4,%0\n"
                     " sub $4,%1\n jnz 1b" : "+r"(p), "+r"(n) :: "rax", "memory");
  if (width == 8)
    __asm__ volatile("xor %%eax,%%eax\n1: mov %%rax,(%0)\n add $8,%0\n"
                     " sub $8,%1\n jnz 1b" : "+r"(p), "+r"(n) :: "rax", "memory");
  if (width == 16)
    __asm__ volatile("pxor %%xmm0,%%xmm0\n1: movdqu %%xmm0,(%0)\n add $16,%0\n"
                     " sub $16,%1\n jnz 1b" : "+r"(p), "+r"(n) :: "xmm0", "memory");
  if (width == 1)
    __asm__ volatile("rep stosb" : "+D"(p), "+c"(n) : "a"(0) : "memory");
}
__attribute__((target("xsave"))) static void full(void) {
  _xsave64(area, ~0ull);
  _xrstor64(area, ~0ull);
}

int main(void) {
  unsigned a, b, c, d;
  __cpuid_count(13, 0, a, b, c, d);
  printf("{\"what\":\"size of all enabled state\",\"bytes\":%u}\n", b);
  TIME("zero 4 KiB, 4 bytes", zero(4));
  TIME("zero 4 KiB, 8 bytes", zero(8));
  TIME("zero 4 KiB, 16 bytes", zero(16));
  TIME("zero 4 KiB, rep stosb", zero(1));
  TIME("save and restore xmm0",
       __asm__ volatile("movdqu %%xmm0,%0\n movdqu %0,%%xmm0" : "+m"(area)::));
  TIME("fxsave and fxrstor", _fxsave64(area); _fxrstor64(area));
  TIME("xsave and xrstor", full());
}
