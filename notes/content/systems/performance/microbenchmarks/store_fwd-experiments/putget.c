#include <stdint.h>
#include <string.h>

struct msg { uint32_t len, crc; };

uint64_t putget(struct msg *m, uint32_t len, uint32_t crc) {
  uint64_t word;
  m->len = len;
  m->crc = crc;
  memcpy(&word, m, 8);
  return word;
}

uint64_t join(struct msg *m, uint32_t len, uint32_t crc) {
  m->len = len;
  m->crc = crc;
  return (uint64_t)crc << 32 | len;
}
