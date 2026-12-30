// The shuffle that Arkin et al. printed in 1999, with the generator they
// printed, for every seed that "milliseconds since midnight" can give.
// 200 decks are dealt from random seeds. For each we ask how many seeds
// put the same five cards in the same five places.
// cc -O2 -o /tmp/seeds seeds.c && /tmp/seeds > seeds.txt
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { DAY = 86400000, DEALS = 200 };
// Ten at the table: seat 1's two cards and, after a burned card, the flop.
static const int place[5] = {1, 11, 22, 23, 24};

static uint32_t deal(uint32_t seed, uint8_t *card) {
  for (int i = 1; i <= 52; i++) card[i] = i;
  for (int i = 1; i <= 52; i++) {
    seed = seed * 134775813u + 1;
    int j = (int)(51 * ((double)seed / (double)0xffffffffu)) + 1;
    uint8_t t = card[j];
    card[j] = card[i];
    card[i] = t;
  }
  uint32_t key = 0;
  for (int i = 0; i < 5; i++) key = key * 64 + card[place[i]];
  return key;
}

int main(void) {
  static uint8_t wanted[1 << 27];  // one bit for each 30-bit key
  uint8_t card[53];
  uint32_t key[DEALS];
  int found[DEALS] = {0}, last_home = 0;
  srand(20261230);
  for (int d = 0; d < DEALS; d++) {
    uint32_t seed = (uint32_t)(((uint64_t)rand() << 20 ^ rand()) % DAY);
    key[d] = deal(seed, card);
    wanted[key[d] >> 3] |= 1 << (key[d] & 7);
  }
  for (uint32_t s = 0; s < DAY; s++) {
    uint32_t k = deal(s, card);
    last_home += card[52] == 52;
    if (wanted[k >> 3] >> (k & 7) & 1)
      for (int d = 0; d < DEALS; d++) found[d] += key[d] == k;
  }
  int alone = 0, extra = 0, most = 0;
  for (int d = 0; d < DEALS; d++) {
    alone += found[d] == 1;
    extra += found[d] - 1;
    if (found[d] > most) most = found[d];
  }
  printf("%d seeds, %d deals\n", DAY, DEALS);
  printf("five cards fit one seed only: %d deals; other seeds per deal: %.3f on average; most seeds for one deal: %d\n", alone, (double)extra / DEALS, most);
  printf("expected other seeds if decks were fair: %.3f\n", (double)DAY / (52. * 51 * 50 * 49 * 48));
  printf("seeds that leave card 52 in place 52: %d\n", last_home);
}
