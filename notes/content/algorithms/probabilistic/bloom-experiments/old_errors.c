/* RocksDB's old filter at 50 bits per key: which steps let absent keys through,
   and what is left with fewer probes.
   usage: old_errors keys bits_per_key absent_keys probes [new]
   The committed old_errors.txt says which runs it holds. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "old_loop.c"

typedef uint64_t u64;
typedef uint32_t u32;

static u64 mix(u64 k) { /* MurmurHash3's 64-bit finalizer */
  k ^= k >> 33; k *= 0xff51afd7ed558ccdULL;
  k ^= k >> 33; k *= 0xc4ceb9fe1a85ec53ULL;
  return k ^ k >> 33;
}

int main(int argc, char **argv) {
  if (argc < 5) return 1;
  u64 keys = atoll(argv[1]), absent = atoll(argv[3]), lines = (keys * atoi(argv[2]) + 511) / 512 | 1;
  int k = atoi(argv[4]), fresh = argc > 5 && !strcmp(argv[5], "new");
  u64 *array = calloc(lines * 8, 8), left[10] = {0}, all = 0, ones = 0;
  for (int looking = 0; looking < 2; looking++)
    for (u64 j = 0; j < (looking ? absent : keys); j++) {
      u64 x = mix(j * 2 + 1 + looking), at; /* added keys odd, absent keys even */
      int bit[32], i;
      if (fresh) { at = ((x & 0xffffffff) * lines >> 32) * 512; new_bits(x >> 32, k, bit); }
      else { at = (u32)x % lines * 512; old_bits((u32)x, k, bit); }
      for (i = 0; i < k; i++) {
        u64 p = at + bit[i];
        if (!looking) array[p >> 6] |= 1ULL << (p & 63);
        else if (!(array[p >> 6] >> (p & 63) & 1)) break;
      }
      if (looking && i == k) {
        int step = (bit[1] - bit[0]) & 511;
        all++, left[step ? 9 - __builtin_ctz(step) : 0]++; /* a cycle of 2^this bits */
      }
    }
  for (u64 w = 0; w < lines * 8; w++) ones += __builtin_popcountll(array[w]);
  printf("%s loop, %2d probes, %.1f%% ones, left per million: %.4g", fresh ? "new" : "old", k, ones / 5.12 / lines, 1e6 * all / absent);
  if (!fresh) {
    printf("; by bits in the step's cycle:");
    for (int i = 0; i < 10; i++) printf(" %d: %.1f", 1 << i, 1e6 * left[i] / absent);
  }
  puts("");
}
