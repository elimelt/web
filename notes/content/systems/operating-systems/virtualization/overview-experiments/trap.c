// A trap-and-emulate hypervisor for one guest, built from a signal handler.
// gcc -O1 -mno-red-zone -o trap trap.c
// ./trap popf; ./trap sti; ./trap nested
#define _GNU_SOURCE
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/time.h>
#include <sys/ucontext.h>
#include <unistd.h>

static void guest(const char *how), finish(void);

// The guest's own interrupt handler notes whether it cut into a critical section.
static volatile int heard, inside, cut_in;
static void guest_interrupt(void) { heard++, cut_in += inside; }

static volatile int guest_if = 1, pending, fired;

static void stopped(int sig, siginfo_t *i, void *u) {
  greg_t *reg = ((ucontext_t *)u)->uc_mcontext.gregs;
  unsigned char *next = (unsigned char *)reg[REG_RIP];

  if (sig == SIGALRM)      // timer
    pending = 1, fired++;
  else if (*next == 0xfa)  // cli
    guest_if = 0, reg[REG_RIP]++;
  else if (*next == 0xfb)  // sti
    guest_if = 1, reg[REG_RIP]++;
  else
    _exit(1);

  if (pending && guest_if)
    pending = 0, guest_interrupt();
  if (fired == 100)
    finish();
}

int main(int argc, char **argv) {
  struct sigaction sa = {.sa_sigaction = stopped,
                         .sa_flags = SA_SIGINFO};
  sigfillset(&sa.sa_mask);
  sigaction(SIGSEGV, &sa, 0);
  sigaction(SIGALRM, &sa, 0);
  struct itimerval every_10_ms = {{0, 10000}, {0, 10000}};
  setitimer(ITIMER_REAL, &every_10_ms, 0);
  guest(argc > 1 ? argv[1] : "popf");  // in user mode, at full speed
}

static void finish(void) {
  char s[100];
  int n = snprintf(s, sizeof s, "fired %d, heard %d, inside a critical section %d\n", fired, heard, cut_in);
  _exit(write(1, s, n) != n);
}

// The guest: a kernel that enters a critical section, leaves it, and waits for the next interrupt.
static long shared;

static void section(void) {
  asm volatile("pushf; pop %%rax; cli; mov %%rbx, %0; push %%rax; popf" : "=m"(shared)::"rax", "cc");
}

static long save(void) {
  long flags;
  asm volatile("pushf; pop %0; cli" : "=r"(flags));
  return flags;
}

static void restore(long flags) {  // Linux's way since 5.12
  if (flags & 0x200) asm volatile("sti");
}

static void nested_section(void) {
  long outer = save();
  inside = 1;
  long inner = save();
  shared++;
  restore(inner);                                 // interrupts were off, so this should change nothing
  for (volatile int i = 0; i < 20000000; i++) {}  // long enough for the timer to fire
  inside = 0;
  restore(outer);
}

static void guest(const char *how) {
  for (;;) {
    int before = heard;
    if (!strcmp(how, "nested")) {
      nested_section();
    } else if (!strcmp(how, "sti")) {
      long flags = save();
      shared++;
      restore(flags);
    } else {
      section();
    }
    while (heard == before) {}
  }
}
