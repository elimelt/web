/* Which bits of a 512-bit line a key uses in RocksDB's two filters.
   Reduced from util/bloom_impl.h (LegacyLocalityBloomImpl<false>
   and FastLocalBloomImpl) for 64-byte lines. RocksDB is licensed
   under GPLv2 and Apache 2.0. rocksdb_loops.c counts with this file. */
#include <stdint.h>

void old_bits(uint32_t h, int probes, int bit[]) {
  uint32_t step = (h >> 17) | (h << 15);
  for (int i = 0; i < probes; i++) {
    bit[i] = h % 512;
    h += step;
  }
}

void new_bits(uint32_t h, int probes, int bit[]) {
  for (int i = 0; i < probes; i++) {
    bit[i] = h >> 23;
    h *= 0x9e3779b9;
  }
}
