// How often flipping input bit i flips output bit j, over 2^22 inputs, after
// each step of a mixer. gcc -O2 avalanche.c -lm && ./a.out > avalanche.txt
#include <math.h>
#include <stdio.h>
#include "mixers.c"

enum { N = 1 << 22 };
typedef struct { int right; uint64_t times; } step;  // times 1: no product
#define SPLIT1 {30, 0xbf58476d1ce4e5b9}
#define SPLIT2 {27, 0x94d049bb133111eb}
#define MURMUR1 {33, 0xff51afd7ed558ccd}
#define MURMUR2 {33, 0xc4ceb9fe1a85ec53}
static const struct { const char *name; step s[3]; } ROW[] = {
  {"SplitMix64: x ^= x >> 30", {{30, 1}}},
  {"  x *= 0xbf58476d1ce4e5b9", {SPLIT1}},
  {"  x ^= x >> 27", {SPLIT1, {27, 1}}},
  {"  x *= 0x94d049bb133111eb", {SPLIT1, SPLIT2}},
  {"  x ^= x >> 31", {SPLIT1, SPLIT2, {31, 1}}},
  {"its two products alone", {{0, 0xbf58476d1ce4e5b9}, {0, 0x94d049bb133111eb}}},
  {"its three shifts alone", {{30, 1}, {27, 1}, {31, 1}}},
  {"fmix64: x ^= x >> 33", {{33, 1}}},
  {"  x *= 0xff51afd7ed558ccd", {MURMUR1}},
  {"  x ^= x >> 33", {MURMUR1, {33, 1}}},
  {"  x *= 0xc4ceb9fe1a85ec53", {MURMUR1, MURMUR2}},
  {"  x ^= x >> 33", {MURMUR1, MURMUR2, {33, 1}}},
};

static inline uint64_t run(const step *s, uint64_t x) {
  for (int i = 0; i < 3 && s[i].times; i++) {
    if (s[i].right) x ^= x >> s[i].right;
    x *= s[i].times;
  }
  return x;
}

static void measure(const char *name, const step *s, int counter) {
  double worst = 0, sum = 0, flips = 0;
  int fixed = 0, near = 0;
  for (int i = 0; i < 64; i++) {
    uint64_t plane[23] = {0};  // 64 counters side by side: bit j of plane k is worth 2^k
    uint64_t state = 1;
    for (int n = 0; n < N; n++) {
      uint64_t x = counter ? (uint64_t)n : xorshift64star(&state);
      uint64_t d = run(s, x) ^ run(s, x ^ 1ull << i);
      for (int k = 0; d; k++) {
        uint64_t carry = plane[k] & d;
        plane[k] ^= d;
        d = carry;
      }
    }
    for (int j = 0; j < 64; j++) {
      int c = 0;
      for (int k = 0; k < 23; k++) c += (plane[k] >> j & 1) << k;
      double p = (double)c / N, off = fabs(p - 0.5);
      flips += p, sum += off;
      if (off > worst) worst = off;
      fixed += c == 0 || c == N;
      near += off < 0.01;
    }
  }
  printf("%-28s %5.1f %6d %6d %9.5f %9.5f\n", name, flips / 64, fixed, near, worst, sum / 4096);
}

int main(void) {
  for (int counter = 0; counter < 2; counter++) {
    printf("%s\n%-28s %5s %6s %6s %9s %9s\n", counter ? "\nInputs 0 to 2^22 - 1" : "Random inputs", "after", "flips", "fixed", "near", "worst", "mean off");
    for (unsigned r = 0; r < sizeof ROW / sizeof *ROW; r++) measure(ROW[r].name, ROW[r].s, counter);
  }
  double sd = 0.5 / sqrt(N);
  printf("\nflips: mean number of output bits that change. fixed: pairs (of 4096) that change always or never.\n"
         "near: pairs within 0.01 of 0.5. worst, mean off: distance from 0.5.\n"
         "Sampling alone gives a mean of %.5f and a worst of about %.5f.\n", sd * sqrt(2 / M_PI), 3.7 * sd);
}
