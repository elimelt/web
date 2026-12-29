#include <stdint.h>
typedef unsigned __int128 u128;

// Each returns 64 bits. Use the highest ones first.

uint64_t multiply(uint64_t x, uint64_t a) {
  return a * x;  // a is odd
}

uint64_t multiply_add(uint64_t x, u128 a, u128 b) {
  return (a * x + b) >> 64;
}

uint64_t mix(uint64_t x, uint64_t seed) {
  x ^= seed;
  x = (x ^ x >> 33) * 0xff51afd7ed558ccd;
  x = (x ^ x >> 33) * 0xc4ceb9fe1a85ec53;
  return x ^ x >> 33;
}

uint64_t tabulate(uint64_t x, uint64_t table[8][256]) {
  uint64_t h = 0;
  for (int i = 0; i < 8; i++, x >>= 8)
    h ^= table[i][x & 255];
  return h;
}

// A cubic polynomial modulo the prime 2^61 - 1.
static const uint64_t P = (1ULL << 61) - 1;
static uint64_t mod_p(u128 z) {
  uint64_t r = (z & P) + (z >> 61);
  return r >= P ? r - P : r;
}
uint64_t cubic(uint64_t x, const uint64_t c[4]) {
  uint64_t h = c[0];
  x %= P;
  for (int i = 1; i < 4; i++)
    h = mod_p((u128)h * x + c[i]);
  return h << 3;
}
