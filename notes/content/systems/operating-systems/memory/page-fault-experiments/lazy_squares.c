#define _GNU_SOURCE
#include <signal.h>
#include <stdio.h>
#include <sys/mman.h>

enum { N = 1 << 20, PAGE = 4096, PER = 512 };
// sq[i] is i * i, computed at first use
static long *volatile sq;
static volatile int filled;

static void fill(int sig, siginfo_t *info, void *context) {
  long i = (long *)info->si_addr - sq;
  if (i < 0 || i >= N) {
    signal(SIGSEGV, SIG_DFL); // outside sq: default action
    return;
  }
  i -= i % PER;               // first number of that page
  mprotect(sq + i, PAGE, PROT_READ | PROT_WRITE);
  for (long k = i; k < i + PER; k++) sq[k] = k * k;
  filled++;
}

int main(void) {
  struct sigaction on = {.sa_sigaction = fill,
                         .sa_flags = SA_SIGINFO};
  sigaction(SIGSEGV, &on, 0);
  sq = mmap(0, N * sizeof(long), PROT_NONE,
            MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  printf("%ld\n", sq[3] + sq[4]);
  printf("%ld\n", sq[1000000]);
  printf("%d of %d pages filled\n", filled, N / PER);
  printf("%ld\n", sq[-1]);
}
