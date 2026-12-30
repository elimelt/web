// How often does a line change hands when cores share it? An atomic add
// returns the old value: if it is the one this core left there, nobody else
// wrote the line in between and it never moved.
//   cc -O2 -pthread -o count_trips count_trips.c && ./count_trips CORES LINES [MS]
// count_trips_results.jsonl: nine runs of 200 ms for each setting.
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <x86intrin.h>

enum { CORES = 8, LINES = 64 };
typedef struct { _Alignas(64) _Atomic uint64_t at; } line;
static line data[LINES], stop, go, ready;
static int cores, k;
static long updates[CORES], moved[CORES];
static uint64_t cycles[CORES];

static void *work(void *arg) {
  int me = (int)(intptr_t)arg;
  cpu_set_t one;
  CPU_ZERO(&one);
  CPU_SET(me, &one);
  if (pthread_setaffinity_np(pthread_self(), sizeof one, &one)) exit(2);
  uint64_t left[LINES] = {0};
  long n = 0, m = 0;
  atomic_fetch_add(&ready.at, 1);
  while (!atomic_load(&go.at)) _mm_pause();
  uint64_t t = __rdtsc();
  for (; !atomic_load_explicit(&stop.at, memory_order_acquire); n++)
    for (int i = 0; i < k; i++) {
      uint64_t was = atomic_fetch_add(&data[i].at, 1);
      m += was != left[i];
      left[i] = was + 1;
    }
  cycles[me] = __rdtsc() - t;
  updates[me] = n;
  moved[me] = m;
  return 0;
}

int main(int argc, char **argv) {
  if (argc < 3) return 2;
  cores = atoi(argv[1]);
  k = atoi(argv[2]);
  if (cores < 1 || cores > CORES || k < 1 || k > LINES) return 2;
  pthread_t t[CORES];
  for (int i = 0; i < cores; i++) pthread_create(&t[i], 0, work, (void *)(intptr_t)i);
  while (atomic_load(&ready.at) < (uint64_t)cores) usleep(100);
  atomic_store(&go.at, 1);
  usleep((argc > 3 ? atoi(argv[3]) : 50) * 1000);
  atomic_store(&stop.at, 1);
  long n = 0, m = 0;
  double c = 0;
  for (int i = 0; i < cores; i++) pthread_join(t[i], 0), n += updates[i], m += moved[i], c += cycles[i];
  printf("{\"cores\":%d,\"lines\":%d,\"cycles\":%.0f,\"trips_per_line\":%.3f}\n", cores, k, c / n, (double)m / n / k);
}
