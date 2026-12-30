// The shuffle that Arkin et al. printed in 1999, with the generator they
// printed, for every seed that "milliseconds since midnight" can give.
// Five known cards in known places leave how many seeds? Counted for each of
// the 86,400,000 decks, nothing is sampled. Needs 400 MB.
// cc -O2 -o /tmp/seeds seeds.c && /tmp/seeds > seeds.txt
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

enum { DAY = 86400000, ROWS = 52 * 52 * 52 * 52 * 52 };
// Ten at the table: seat 1's two cards and, after a burned card, the flop.
static const int place[5] = {1, 11, 22, 23, 24};

int main(void) {
  uint8_t *seeds = calloc(ROWS, 1);  // how many seeds give each row of five
  uint8_t card[53];
  int last_home = 0;
  for (uint32_t s = 0; s < DAY; s++) {
    uint32_t seed = s;
    for (int i = 1; i <= 52; i++) card[i] = i;
    for (int i = 1; i <= 52; i++) {
      seed = seed * 134775813u + 1;
      int j = (int)(51 * ((double)seed / (double)0xffffffffu)) + 1;
      uint8_t t = card[j];
      card[j] = card[i];
      card[i] = t;
    }
    uint32_t key = 0;
    for (int i = 0; i < 5; i++) key = key * 52 + card[place[i]] - 1;
    if (++seeds[key] == 0) return 1;  // more than 255 would not fit
    last_home += card[52] == 52;
  }
  int64_t alone = 0, wrong = 0;
  int most = 0;
  for (uint32_t k = 0; k < ROWS; k++) {
    int c = seeds[k];
    alone += c == 1;
    wrong += (int64_t)c * (c - 1);
    if (c > most) most = c;
  }
  printf("%d seeds, each taken once as the right one\n", DAY);
  printf("five cards fit the right seed only: %lld decks, %.4f of all\n", (long long)alone, (double)alone / DAY);
  printf("wrong seeds that fit too: %.4f on average; most seeds for one row of five: %d\n", (double)wrong / DAY, most);
  printf("wrong seeds expected if decks were fair: %.4f\n", (DAY - 1) / (52. * 51 * 50 * 49 * 48));
  printf("seeds that leave card 52 in place 52: %d\n", last_home);
}
