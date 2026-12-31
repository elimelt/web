#define _GNU_SOURCE
// What reading the clock costs, and how often something else runs on this CPU.
//   gcc -O2 clocks.c -o clocks && taskset -c 2 ./clocks 10
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <time.h>
#include <x86intrin.h>

static int less(const void *a, const void *b) {
  double x = *(double *)a, y = *(double *)b;
  return (x > y) - (x < y);
}
static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}
static double thread_time(void) {
  struct timespec t;
  clock_gettime(CLOCK_THREAD_CPUTIME_ID, &t);
  return t.tv_sec * 1e9 + t.tv_nsec;
}
enum { RUNS = 41, N = 200000 };

int main(int argc, char **argv) {
  double t0 = now();
  uint64_t c0 = __rdtsc();
  while (now() - t0 < 2e8) {}
  double ns = (now() - t0) / (double)(__rdtsc() - c0);  // nanoseconds in one tick
  printf("the counter runs at %.3f GHz\n", 1 / ns);

  const char *name[] = {"rdtsc", "lfence; rdtsc", "lfence; rdtsc; lfence", "rdtscp", "clock_gettime"};
  static double t[5][RUNS];
  for (int r = 0; r < RUNS; r++)
    for (int k = 0; k < 5; k++) {
      unsigned aux;
      struct timespec ts;
      uint64_t a = __rdtsc();
      switch (k) {
        case 0: for (int i = 0; i < N; i++) __rdtsc(); break;
        case 1: for (int i = 0; i < N; i++) { _mm_lfence(); __rdtsc(); } break;
        case 2: for (int i = 0; i < N; i++) { _mm_lfence(); __rdtsc(); _mm_lfence(); } break;
        case 3: for (int i = 0; i < N; i++) __rdtscp(&aux); break;
        case 4: for (int i = 0; i < N; i++) clock_gettime(CLOCK_MONOTONIC, &ts); break;
      }
      t[k][r] = (double)(__rdtsc() - a) * ns / N;
    }
  for (int k = 0; k < 5; k++) {
    qsort(t[k], RUNS, sizeof(double), less);
    printf("%-22s %5.1f ns a call (%.1f to %.1f)\n", name[k], t[k][RUNS / 2], t[k][0], t[k][RUNS - 1]);
  }

  // Read the counter without pause. A gap of over 1 us means that this loop wasn't running.
  double seconds = argc > 1 ? atof(argv[1]) : 10, lost = 0, longest = 0, over10 = 0, over100 = 0;
  long gaps = 0;
  struct rusage u0, u1;
  double cpu0 = thread_time(), wall0 = now();
  getrusage(RUSAGE_THREAD, &u0);
  uint64_t end = __rdtsc() + (uint64_t)(seconds * 1e9 / ns), last = __rdtsc(), c;
  while ((c = __rdtsc()) < end) {
    double g = (double)(c - last) * ns;
    last = c;
    if (g > 1000) {
      gaps++;
      lost += g;
      if (g > longest) longest = g;
      if (g > 1e4) over10++;
      if (g > 1e5) over100++;
    }
  }
  double off = (now() - wall0) - (thread_time() - cpu0);
  getrusage(RUSAGE_THREAD, &u1);
  printf("in %.0f s: %ld gaps over 1 us, %.0f over 10 us, %.0f over 100 us, longest %.0f us, %.2f%% of the time\n",
         seconds, gaps, over10, over100, longest / 1000, lost / seconds / 1e7);
  printf("the guest's kernel ran other threads here %ld times, for %.2f%% of the time\n",
         u1.ru_nivcsw - u0.ru_nivcsw, off / seconds / 1e7);
}
