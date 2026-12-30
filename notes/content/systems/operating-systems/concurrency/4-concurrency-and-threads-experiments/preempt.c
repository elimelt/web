// Two loops that never yield, and a timer that does it for them.
//   preempt        300 ticks of 4 ms
//   preempt race   the loops also yield by themselves
//   preempt mask   the same, with the timer held off during a switch
#define _GNU_SOURCE
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/time.h>
#include <unistd.h>
#include "uthread.c"

static volatile int ticks;

void tick(int signal) {
  (void)signal;
  ticks++;
  yield();
}

void hog(void *count) {
  for (;;) ++*(volatile long *)count;
}

// ---- threads that yield too, and what it takes to make that safe

static volatile sig_atomic_t off;  // "interrupts disabled"

void careful_yield(void) {
  off = 1;
  yield();
  off = 0;
}

void careful_tick(int signal) {
  (void)signal;
  ticks++;
  if (!off) careful_yield();
}

void polite(void *count) {
  for (;;) { ++*(volatile long *)count; yield(); }
}

void careful(void *count) {
  off = 0;  // a new thread doesn't come back from careful_yield()
  for (;;) { ++*(volatile long *)count; careful_yield(); }
}

static void died(int signal) {
  char line[80];
  int n = snprintf(line, sizeof line, "%s after %d ticks\n", strsignal(signal), ticks);
  _exit(write(1, line, n) != n);
}

int main(int argc, char **argv) {
  int mask = argc > 1 && !strcmp(argv[1], "mask"), race = argc > 1 && !mask;
  long a = 0, b = 0;
  void (*loop)(void *) = mask ? careful : race ? polite : hog;
  spawn(loop, &a);
  spawn(loop, &b);

  static char other[1 << 16];
  sigaltstack(&(stack_t){.ss_sp = other, .ss_size = sizeof other}, NULL);
  sigaction(SIGSEGV, &(struct sigaction){.sa_handler = died, .sa_flags = SA_ONSTACK}, NULL);
  sigaction(SIGILL, &(struct sigaction){.sa_handler = died, .sa_flags = SA_ONSTACK}, NULL);
  sigaction(SIGALRM, &(struct sigaction){.sa_handler = mask ? careful_tick : tick, .sa_flags = SA_NODEFER}, NULL);
  setitimer(ITIMER_REAL, &(struct itimerval){{0, 4000}, {0, 4000}}, NULL);
  while (ticks < 300) if (mask) careful_yield(); else if (race) yield();
  setitimer(ITIMER_REAL, &(struct itimerval){0}, NULL);
  printf("%d ticks, a counted to %ld, b to %ld\n", ticks, a, b);
}
