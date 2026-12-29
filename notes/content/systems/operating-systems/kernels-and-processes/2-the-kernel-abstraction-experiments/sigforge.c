// sigforge.c: a signal handler edits the registers the kernel saved for it.
//   gcc -O1 -o sigforge sigforge.c && ./sigforge > sigforge.tsv
// Each edit runs in its own child, which then reports what it got back.
#define _GNU_SOURCE
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <ucontext.h>
#include <unistd.h>

enum { IF = 0x200, IOPL = 0x3000 };
static int edit;

static void handler(int sig, siginfo_t *info, void *frame) {
  greg_t *saved = ((ucontext_t *)frame)->uc_mcontext.gregs;
  saved[REG_RIP] += 2;           // step over the bad instruction
  if (edit == 1)
    saved[REG_EFL] ^= IF | IOPL; // interrupts off, I/O ports open
  if (edit == 2)
    saved[REG_CSGSFS] ^= 0x23;   // cs: 0x33 becomes 0x10, ring 0
  if (edit == 3)
    saved[REG_RIP] = 1L << 62;   // an address that cannot exist
}

static long flags(void) {
  long f;
  __asm__("pushfq; popq %0" : "=r"(f));
  return f;
}

int main(void) {
  setvbuf(stdout, NULL, _IONBF, 0);
  for (edit = 0; edit < 4; edit++) {
    if (fork() == 0) {
      struct sigaction sa = {.sa_sigaction = handler, .sa_flags = SA_SIGINFO | SA_RESETHAND};
      sigaction(SIGILL, &sa, NULL);
      __asm__ volatile("ud2" ::: "memory", "cc");
      long after = flags();
      unsigned short cs;
      __asm__("mov %%cs, %0" : "=r"(cs));
      printf("%d\tresumed\tcs 0x%x\tIF %d\tIOPL %ld\n", edit, cs, !!(after & IF), (after & IOPL) >> 12);
      _exit(0);
    }
    int st;
    wait(&st);
    if (WIFSIGNALED(st)) printf("%d\tkilled\tSIG%s\n", edit, sigabbrev_np(WTERMSIG(st)));
  }
}
