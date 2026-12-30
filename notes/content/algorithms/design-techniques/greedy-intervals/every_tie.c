/* Runs "fewest overlaps first" and "ends first" on every list of n jobs, with
   ties broken in every order, against the best of all subsets.

   Whole ends from 0 to n are enough. Give each end its rank among the ends,
   and each start the number of different ends at or before it. That keeps every
   overlap and the order of the ends, and neither rule looks at anything else.

   Also counts the patterns of overlaps, taking two lists as the same when one
   turns into the other by renumbering the jobs, and those on which "fewest
   overlaps" can lose.

   gcc -O2 -o every_tie every_tie.c && ./every_tie 7        (about 5 s) */
#include <stdio.h>
#include <stdlib.h>

static int N, C, S[64], F[64], pick[8];
static unsigned char ov[64][64];
static int adj[8], key[8], low, high;

static void go(int left, int kept, int k) {
  if (!left) {
    if (k < low) low = k;
    if (k > high) high = k;
    return;
  }
  int m = 99, open = 0;
  for (int i = 0; i < N; i++) if (left >> i & 1 && key[i] < m) m = key[i];
  for (int i = 0; i < N; i++) if (left >> i & 1 && key[i] == m) {
    if (adj[i] & kept) left &= ~(1 << i);
    else open |= 1 << i;
  }
  if (!open) { go(left, kept, k); return; }
  for (int i = 0; i < N; i++) if (open >> i & 1) go(left & ~(1 << i), kept | 1 << i, k + 1);
}

static long long lists, some[2], every[2];

/* One bit per pair of jobs, set when they overlap. */
static unsigned char seen[1 << 21];
static int patterns, losing;

static void renumber(int d, int used, int *to) {
  if (d < N) {
    for (int i = 0; i < N; i++) if (!(used >> i & 1)) { to[d] = i; renumber(d + 1, used | 1 << i, to); }
    return;
  }
  int code = 0, bit = 0;
  for (int i = 0; i < N; i++) for (int j = 0; j < i; j++, bit++) code |= (adj[to[i]] >> to[j] & 1) << bit;
  seen[code] = 1;
}

static int is_new(void) {
  int code = 0, bit = 0, to[8];
  for (int i = 0; i < N; i++) for (int j = 0; j < i; j++, bit++) code |= (adj[i] >> j & 1) << bit;
  if (seen[code]) return 0;
  renumber(0, 0, to);
  return 1;
}

static void test(void) {
  lists++;
  for (int i = 0; i < N; i++) {
    adj[i] = 0;
    for (int j = 0; j < N; j++) if (i != j && ov[pick[i]][pick[j]]) adj[i] |= 1 << j;
  }
  int best = 0;
  for (int m = 0; m < 1 << N; m++) {
    int size = __builtin_popcount(m), ok = size > best;
    for (int i = 0; ok && i < N; i++) if (m >> i & 1 && adj[i] & m) ok = 0;
    if (ok) best = size;
  }
  for (int rule = 0; rule < 2; rule++) {
    for (int i = 0; i < N; i++) key[i] = rule ? F[pick[i]] : __builtin_popcount(adj[i]);
    low = 99, high = 0;
    go((1 << N) - 1, 0, 0);
    some[rule] += low < best;
    every[rule] += high < best;
    if (!rule && is_new()) { patterns++; losing += low < best; }
  }
}

static void fill(int d, int from) {
  if (d == N) { test(); return; }
  for (int c = from; c < C; c++) { pick[d] = c; fill(d + 1, c); }
}

int main(int argc, char **argv) {
  N = argc > 1 ? atoi(argv[1]) : 6;
  if (N < 1 || N > 7) return 1;
  for (int s = 0; s < N; s++) for (int f = s + 1; f <= N; f++) { S[C] = s; F[C++] = f; }
  for (int i = 0; i < C; i++) for (int j = 0; j < C; j++) ov[i][j] = S[i] < F[j] && S[j] < F[i];
  fill(0, 0);
  printf("%d jobs, %lld lists, %d patterns of overlaps, fewest overlaps can lose on %d\n", N, lists, patterns, losing);
  for (int r = 0; r < 2; r++)
    printf("  %-16s loses with some tie order on %lld, with every tie order on %lld\n",
           r ? "ends first" : "fewest overlaps", some[r], every[r]);
}
