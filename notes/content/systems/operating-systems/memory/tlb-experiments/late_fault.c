// late_fault.c: what does an old, stricter copy of an entry cost?
// After a fork whose child has left, a write makes a page writable again and
// Linux tells no other CPU. A thread on CPU 3 that read the page beforehand
// may still hold the read-only copy. Its next write then faults once, finds
// the table already right, and continues. "read first" is that case; in
// "not read" the thread has no copy, and its write should not fault.
//
// Build: gcc -O2 -pthread -o late_fault late_fault.c   Run: ./late_fault REPS
#define _GNU_SOURCE
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

enum { N = 32 };  // fits a 48-entry TLB with room to spare
#define PAGE 4096L
static char *m;
static int read_first;
static long faulted, again;

static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) perror("affinity"), exit(1);
}
static long faults(void) {
  struct rusage r;
  getrusage(RUSAGE_THREAD, &r);
  return r.ru_minflt;
}
static void meet(volatile int *at, int want) {
  while (*at < want) __asm__ volatile("pause");
}
static volatile int turn;  // spinning, so that neither thread leaves its CPU

static void *other(void *arg) {
  (void)arg;
  pin(3);
  volatile char sink = 0;
  meet(&turn, 1);
  if (read_first)
    for (int k = 0; k < 100; k++)
      for (long i = 0; i < N; i++) sink += m[i * PAGE];
  turn = 2;
  meet(&turn, 3);
  long f0 = faults();
  for (long i = 0; i < N; i++) m[i * PAGE + 1] = 5;
  long f1 = faults();
  for (long i = 0; i < N; i++) m[i * PAGE + 2] = 6;
  again = faults() - f1;
  faulted = f1 - f0;
  return 0;
}

int main(int argc, char **argv) {
  int reps = argc > 1 ? atoi(argv[1]) : 5;
  pin(2);
  for (int r = 0; r < reps; r++)
    for (read_first = 0; read_first < 2; read_first++) {
      m = mmap(0, N * PAGE, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
      madvise(m, N * PAGE, MADV_NOHUGEPAGE);
      for (long i = 0; i < N; i++) m[i * PAGE] = 1;
      pthread_t t;
      turn = 0;
      pthread_create(&t, 0, other, 0);
      usleep(20000);
      pid_t c = fork();
      if (!c) _exit(0);
      waitpid(c, 0, 0);
      turn = 1;
      meet(&turn, 2);
      long f0 = faults();
      for (long i = 0; i < N; i++) m[i * PAGE] = 3;  // read-only to writable
      long mine = faults() - f0;
      turn = 3;
      pthread_join(t, 0);
      printf("{\"rep\":%d,\"other\":\"%s\",\"pages\":%d,\"faults_first_cpu\":%ld,\"faults_other_cpu\":%ld,\"faults_again\":%ld}\n", r,
             read_first ? "read first" : "not read", N, mine, faulted, again);
      munmap(m, N * PAGE);
    }
  return 0;
}
