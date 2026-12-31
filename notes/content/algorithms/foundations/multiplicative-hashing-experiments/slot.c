/* gcc -O2 slot.c && ./a.out: the slots of the keys 1 to 8 in a table of 8. */
#include <stdint.h>
#include <stdio.h>

/* A slot from 0 to 2^bits - 1, for bits from 1 to 64. */
static uint64_t slot(uint64_t key, int bits) {
  return key * 0x9e3779b97f4a7c15u >> (64 - bits);
}

int main(void) {
  for (uint64_t key = 1; key <= 8; key++)
    printf("%d ", (int)slot(key, 3));
  puts("");
}
