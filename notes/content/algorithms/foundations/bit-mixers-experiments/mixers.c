#include <stdint.h>

uint64_t splitmix64(uint64_t *state) {
  uint64_t z = *state += 0x9e3779b97f4a7c15;
  z = (z ^ z >> 30) * 0xbf58476d1ce4e5b9;
  z = (z ^ z >> 27) * 0x94d049bb133111eb;
  return z ^ z >> 31;
}

uint64_t fmix64(uint64_t h) {  // MurmurHash3, 64 bits
  h = (h ^ h >> 33) * 0xff51afd7ed558ccd;
  h = (h ^ h >> 33) * 0xc4ceb9fe1a85ec53;
  return h ^ h >> 33;
}

uint32_t fmix32(uint32_t h) {  // MurmurHash3, 32 bits
  h = (h ^ h >> 16) * 0x85ebca6b;
  h = (h ^ h >> 13) * 0xc2b2ae35;
  return h ^ h >> 16;
}

uint64_t xorshift64star(uint64_t *state) {  // state != 0
  uint64_t x = *state;
  x ^= x >> 12;
  x ^= x << 25;
  x ^= x >> 27;
  *state = x;
  return x * 0x2545f4914f6cdd1d;
}

uint64_t lcg(uint64_t *state) {
  return *state = *state * 6364136223846793005 + 1442695040888963407;
}

uint64_t unshift(uint64_t y, int s) {  // inverse of x ^ x >> s
  for (; s < 64; s *= 2) y ^= y >> s;
  return y;
}

uint64_t inverse(uint64_t c) {  // c * inverse(c) == 1, for odd c
  uint64_t i = c;               // right in the low 3 bits
  for (int k = 0; k < 5; k++) i *= 2 - c * i;
  return i;
}

uint64_t unfmix64(uint64_t y) {
  y = unshift(y, 33) * inverse(0xc4ceb9fe1a85ec53);
  y = unshift(y, 33) * inverse(0xff51afd7ed558ccd);
  return unshift(y, 33);
}
