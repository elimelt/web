/* How rare is a set of four-by-four lists with a matching from which no order
   of moves ends? A move takes a company and a student who would rather have
   each other, pairs them, and pairs the two they left behind.

   gcc -O2 -o /tmp/rare rare_trap.c && /tmp/rare 60000000 11     (about 2.5 min) */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static uint64_t x;
static uint32_t rnd(void) { x ^= x << 13; x ^= x >> 7; x ^= x << 17; return x >> 32; }

/* P[k] is the k-th permutation and Q[k] its inverse. As lists, P[k][i] is a
   rank; as matchings, P[k][c] is the student of company c. */
static int P[24][4], Q[24][4], after[24][4][4];

int main(int argc, char **argv) {
  long trials = argc > 1 ? atol(argv[1]) : 3000000;
  x = 88172645463325252ULL ^ ((uint64_t)(argc > 2 ? atol(argv[2]) : 7) * 0x9E3779B97F4A7C15ULL);
  int n = 0, id[256];
  for (int i = 0; i < 256; i++) {
    int p[4] = {i & 3, i >> 2 & 3, i >> 4 & 3, i >> 6 & 3};
    if ((1 << p[0] | 1 << p[1] | 1 << p[2] | 1 << p[3]) != 15) continue;
    for (int j = 0; j < 4; j++) P[n][j] = p[j], Q[n][p[j]] = j;
    id[i] = n++;
  }
  for (int m = 0; m < 24; m++)
    for (int c = 0; c < 4; c++)
      for (int s = 0; s < 4; s++) {
        int p[4];
        for (int j = 0; j < 4; j++) p[j] = P[m][j];
        p[Q[m][s]] = p[c];
        p[c] = s;
        after[m][c][s] = id[p[0] | p[1] << 2 | p[2] << 4 | p[3] << 6];
      }
  long found = 0;
  for (long t = 0; t < trials; t++) {
    int C[4], S[4];
    for (int i = 0; i < 4; i++) C[i] = rnd() % 24, S[i] = rnd() % 24;
    uint32_t next[24], good = 0; /* good: a stable matching can be reached */
    for (int m = 0; m < 24; m++) {
      next[m] = 0;
      for (int c = 0; c < 4; c++)
        for (int s = 0; s < 4; s++)
          if (P[C[c]][s] < P[C[c]][P[m][c]] && P[S[s]][c] < P[S[s]][Q[m][s]]) next[m] |= 1u << after[m][c][s];
      if (!next[m]) good |= 1u << m;
    }
    for (uint32_t was = 0; was != good;) {
      was = good;
      for (int m = 0; m < 24; m++) if (next[m] & good) good |= 1u << m;
    }
    found += good != 0xFFFFFF;
  }
  printf("%ld random sets of lists, %ld with a trap\n", trials, found);
}
