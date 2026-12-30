// What one update of a small structure costs the core that wants it done:
// changing the cache lines itself, or asking the core that owns them.
//
//   cc -O2 -pthread -o share_or_ask share_or_ask.c
//   ./share_or_ask WAY CORES LINES [MILLISECONDS]
//
// WAY is share, lock, split, call or post. Prints one JSON line.
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <x86intrin.h>

enum { CORES = 8, LINES = 64, SLOTS = 16, BATCH = 32 };

typedef _Atomic uint64_t word;
typedef struct { _Alignas(64) word at; char rest[56]; } line;

static line data[LINES], own[CORES][LINES];
static line request[CORES], reply[CORES];
static line queue[CORES][SLOTS], done[CORES];
static line stop, go, ready, left, latch;

#define get(l) atomic_load_explicit(&(l).at, memory_order_acquire)
#define set(l, v) \
  atomic_store_explicit(&(l).at, (v), memory_order_release)

// Every core changes the data itself.
static long share(int k) {
  long n = 0;
  for (; !get(stop); n++)
    for (int i = 0; i < k; i++)
      atomic_fetch_add(&data[i].at, 1);
  return n;
}

// A caller sends a request and waits for the answer.
static long call(int me) {
  uint64_t n = 0;
  while (!get(stop)) {
    set(request[me], ++n);
    while (get(reply[me]) != n) _mm_pause();
  }
  return n;
}

// The owner is the only core that touches the data,
// so an ordinary load, add and store will do.
static void update(int k) {
  for (int i = 0; i < k; i++) set(data[i], get(data[i]) + 1);
}
static void answer(int callers, int k) {
  uint64_t seen[CORES] = {0};
  while (get(left))
    for (int c = 1; c <= callers; c++)
      if (get(request[c]) != seen[c]) {
        update(k);
        set(reply[c], ++seen[c]);
      }
}

// A caller that doesn't wait: it puts the request in a
// queue, and stops only when all its slots are taken.
static long post(int me) {
  uint64_t n = 0;
  while (!get(stop)) {
    while (n - get(done[me]) == SLOTS) _mm_pause();
    n++;
    set(queue[me][n % SLOTS], n);
  }
  while (get(done[me]) != n) _mm_pause();
  return n;
}
static void drain(int callers, int k) {
  uint64_t seen[CORES] = {0};
  while (get(left))
    for (int c = 1; c <= callers; c++) {
      uint64_t was = seen[c];
      while (seen[c] < was + SLOTS / 2 &&
             get(queue[c][(seen[c] + 1) % SLOTS]) == seen[c] + 1) {
        update(k);
        seen[c]++;
      }
      if (seen[c] != was) set(done[c], seen[c]);
    }
}

// Sharing under one lock, the usual way to change several lines as one.
static long lock(int k) {
  long n = 0;
  for (; !get(stop); n++) {
    while (atomic_exchange(&latch.at, 1))
      while (get(latch)) _mm_pause();
    update(k);
    set(latch, 0);
  }
  return n;
}

// Every core counts in lines of its own and adds them to the shared ones
// once in BATCH updates, as Linux's percpu_counter does.
static long split(int me, int k) {
  long n = 0;
  int kept = 0;
  while (!get(stop)) {
    for (int i = 0; i < k; i++) set(own[me][i], get(own[me][i]) + 1);
    n++;
    if (++kept < BATCH) continue;
    for (int i = 0; i < k; i++) {
      atomic_fetch_add(&data[i].at, kept);
      set(own[me][i], 0);
    }
    kept = 0;
  }
  for (int i = 0; i < k; i++) atomic_fetch_add(&data[i].at, kept);
  return n;
}

static const char *way;
static int cores, k;
static long updates[CORES];
static uint64_t cycles[CORES];

static void *work(void *arg) {
  int me = (int)(intptr_t)arg;
  cpu_set_t one;
  CPU_ZERO(&one);
  CPU_SET(me, &one);
  if (pthread_setaffinity_np(pthread_self(), sizeof one, &one)) exit(2);
  atomic_fetch_add(&ready.at, 1);
  while (!get(go)) _mm_pause();
  uint64_t t = __rdtsc();
  if (!strcmp(way, "share")) updates[me] = share(k);
  else if (!strcmp(way, "lock")) updates[me] = lock(k);
  else if (!strcmp(way, "split")) updates[me] = split(me, k);
  else if (me == 0 && !strcmp(way, "call")) answer(cores - 1, k);
  else if (me == 0) drain(cores - 1, k);
  else updates[me] = !strcmp(way, "call") ? call(me) : post(me);
  cycles[me] = __rdtsc() - t;
  if (me) atomic_fetch_sub(&left.at, 1);
  return 0;
}

int main(int argc, char **argv) {
  if (argc < 4) return 2;
  way = argv[1];
  cores = atoi(argv[2]);
  k = atoi(argv[3]);
  int ms = argc > 4 ? atoi(argv[4]) : 50;
  if (cores < 1 || cores > CORES || k < 1 || k > LINES) return 2;
  int asks = !strcmp(way, "call") || !strcmp(way, "post");
  set(left, cores - 1);
  pthread_t t[CORES];
  for (int i = 0; i < cores; i++)
    if (pthread_create(&t[i], 0, work, (void *)(intptr_t)i)) return 2;
  while (get(ready) < (uint64_t)cores) usleep(100);
  set(go, 1);
  usleep(ms * 1000);
  set(stop, 1);
  for (int i = 0; i < cores; i++) pthread_join(t[i], 0);

  long total = 0;
  double spent = 0;
  for (int i = asks; i < cores; i++) total += updates[i], spent += cycles[i];
  // No update may be lost, whichever way it was made.
  for (int i = 0; i < k; i++)
    if (get(data[i]) != (uint64_t)total) return fprintf(stderr, "lost updates\n"), 1;
  printf("{\"way\":\"%s\",\"cores\":%d,\"lines\":%d,\"per_update\":%.1f", way, cores, k, spent / total);
  if (asks) printf(",\"owner\":%.1f", (double)cycles[0] / total);
  printf("}\n");
}
