/* Absent keys left after each probe of filters with the same memory:
     independent  every probe anywhere in the whole array, by its own hash
     new          RocksDB format_version 5: one 64-byte line, remixed hash
     old          RocksDB before that: one 64-byte line, a fixed step
     scattered    the old loop looks, but the added keys wrote their bits
                  at random places of their line instead of in steps
   The bits inside a line come from old_loop.c, the code printed in the note.
   usage: rocksdb_loops keys bits_per_key absent_keys    (JSON on stdout)
   The committed rocksdb_loops.json is from: 100000 50 200000000 */
#include <stdio.h>
#include <stdlib.h>
#include "old_loop.c"

typedef uint64_t u64;
typedef uint32_t u32;

static u64 mix(u64 k) { /* MurmurHash3's 64-bit finalizer */
  k ^= k >> 33; k *= 0xff51afd7ed558ccdULL;
  k ^= k >> 33; k *= 0xc4ceb9fe1a85ec53ULL;
  return k ^ k >> 33;
}

/* RocksDB's own choice of the number of probes, at the sizes used here. */
static int new_probes(int bits) { return bits <= 10 ? 6 : bits <= 16 ? 9 : bits <= 22 ? 11 : bits <= 25 ? 12 : bits <= 50 ? (bits * 1000 - 1) / 2000 - 1 : 24; }
static int old_probes(int bits) { int k = bits * 0.69; return k > 30 ? 30 : k; }

int main(int argc, char **argv) {
  if (argc < 4) return 1;
  u64 keys = atoll(argv[1]), absent = atoll(argv[3]);
  int bits = atoi(argv[2]);
  const char *name[] = {"independent", "new", "old", "scattered"};
  printf("{\"keys\": %lu, \"bitsPerKey\": %d, \"absent\": %lu", keys, bits, absent);
  for (int f = 0; f < 4; f++) {
    u64 lines = (keys * bits + 511) / 512;
    if (f >= 2) lines |= 1; /* the old filter wants an odd number of lines */
    int k = f >= 2 ? old_probes(bits) : new_probes(bits);
    u64 *array = calloc(lines * 8, 8), left[32] = {0}, stuck = 0, stuck_pass = 0, ones = 0;
    for (int looking = 0; looking < 2; looking++) {
      for (u64 j = 0; j < (looking ? absent : keys); j++) {
        u64 x = mix(j * 2 + 1 + looking), at = 0; /* added keys odd, absent keys even */
        int bit[32] = {0}, i;
        if (f == 1) { at = ((x & 0xffffffff) * lines >> 32) * 512; new_bits(x >> 32, k, bit); }
        if (f >= 2) { at = (u32)x % lines * 512; old_bits((u32)x, k, bit); }
        if (f == 3 && !looking) for (i = 0; i < k; i++) bit[i] = mix(x ^ mix(i)) >> 55;
        int same = f >= 2 && bit[0] == bit[1]; /* a step of 0 */
        for (i = 0; i < k; i++) {
          u64 p = f ? at + bit[i] : (u64)((unsigned __int128)mix(x ^ mix(1000003 + i)) * (lines * 512) >> 64);
          if (!looking) array[p >> 6] |= 1ULL << (p & 63);
          else if (array[p >> 6] >> (p & 63) & 1) left[i]++;
          else break;
        }
        if (looking && same) stuck++, stuck_pass += i == k;
      }
    }
    for (u64 w = 0; w < lines * 8; w++) ones += __builtin_popcountll(array[w]);
    printf(",\n \"%s\": {\"probes\": %d, \"ones\": %.4f", name[f], k, ones / (512. * lines));
    if (f >= 2) printf(", \"stepZero\": %lu, \"stepZeroLeft\": %lu", stuck, stuck_pass);
    printf(", \"left\": [");
    for (int i = 0; i < k; i++) printf("%s%lu", i ? ", " : "", left[i]);
    printf("]}");
    free(array);
  }
  puts("}");
}
