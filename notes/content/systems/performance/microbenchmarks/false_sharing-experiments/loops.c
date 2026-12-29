#include <stdint.h>

void add_atomic(_Atomic uint64_t *c, long n) {
  for (long i = 0; i < n; i++) (*c)++;
}
void add_volatile(volatile uint64_t *c, long n) {
  for (long i = 0; i < n; i++) (*c)++;
}
void add_plain(uint64_t *c, long n) {
  for (long i = 0; i < n; i++) (*c)++;
}
