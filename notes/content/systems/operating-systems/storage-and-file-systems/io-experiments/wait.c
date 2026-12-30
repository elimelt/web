/* wait FILE: what one CPU gets done while a reader waits.
 * A reader and a low-priority program share CPU 1. The answer comes T us after the
 * request, as a timer interrupt, or as a real 4 KiB O_DIRECT read of FILE.
 *   watch  the reader reads the clock until the answer is due
 *   sleep  the reader sleeps, and the interrupt wakes it
 *   disk   the reader sleeps in pread
 * One JSON line each: T, the median time until the reader had its answer, and the CPU
 * time per wait that reached the other program, by the steps it took. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <sched.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <time.h>
#include <unistd.h>

static volatile uint64_t *steps;
static double got[20000];

static double now(void)
{
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec * 1e6 + t.tv_nsec / 1e3;
}
static int up(const void *a, const void *b)
{
  double d = *(double *)a - *(double *)b;
  return d < 0 ? -1 : d > 0;
}
static void other_program(void)
{
  struct sched_param p = {0};
  prctl(PR_SET_PDEATHSIG, SIGKILL);
  sched_setscheduler(0, SCHED_IDLE, &p);
  for (uint64_t x = 1, n = 0;; *steps = ++n)
    for (int i = 0; i < 20; i++) {
      x = x * 6364136223846793005u + n;
      __asm__("" : "+r"(x));
    }
}
static double steps_per_us(void)                /* alone on the CPU */
{
  uint64_t a = *steps;
  double t = now();
  usleep(60000);
  return (*steps - a) / (now() - t);
}

int main(int argc, char **argv)
{
  static const double T[] = {1, 2, 4, 6, 8, 10, 15, 20, 35, 60, 100, 200, 500, 1000, 3000, 13200};
  enum { WATCH, SLEEP, DISK };
  cpu_set_t c;
  CPU_ZERO(&c);
  CPU_SET(1, &c);
  sched_setaffinity(0, sizeof c, &c);
  prctl(PR_SET_TIMERSLACK, 1);
  steps = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_ANONYMOUS, -1, 0);
  if (!fork()) other_program();
  usleep(50000);

  int fd = open(argv[1], O_RDONLY | O_DIRECT);
  void *buf = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  long blocks = lseek(fd, 0, SEEK_END) / 4096;
  srand(getpid());
  for (int how = WATCH; how <= DISK; how++)
    for (unsigned i = 0; i < (how == DISK ? 1 : sizeof T / sizeof *T); i++) {
      double wait = how == DISK ? 0 : T[i], alone = steps_per_us();
      int n = how == DISK ? 8000 : 250000 / wait > 8000 ? 8000 : 250000 / wait;
      uint64_t a = *steps;
      double begin = now();
      for (int k = 0; k < n; k++) {
        double t = now(), due = t + wait;
        if (how == WATCH)
          while (now() < due) ;
        if (how == SLEEP) {
          struct timespec d = {due / 1e6, 0};
          d.tv_nsec = (due - d.tv_sec * 1e6) * 1e3;
          clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &d, 0);
        }
        if (how == DISK && pread(fd, buf, 4096, rand() % blocks * 4096L) != 4096) return 1;
        got[k] = now() - t;
      }
      double each = (now() - begin) / n, other = (*steps - a) / alone / n;
      qsort(got, n, sizeof *got, up);
      printf("{\"how\":\"%s\",\"wait\":%g,\"answer\":%.2f,\"each\":%.2f,\"other\":%.2f}\n",
             how == WATCH ? "watch" : how == SLEEP ? "sleep" : "disk", wait, got[n / 2], each, other);
      fflush(stdout);
    }
}
