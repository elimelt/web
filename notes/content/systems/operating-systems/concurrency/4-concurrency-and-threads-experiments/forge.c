// Builds the first stack of a thread in every possible way and runs each one.
// The stack is ten zeroed words. The address of f goes into word F, counted
// from the top, and the saved stack pointer points at word S; then swap() is
// called. f prints 1.5, then switches back or returns. One JSON object per line.
#define _GNU_SOURCE
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <ucontext.h>
#include <unistd.h>

void swap(void ***save, void **load);

static void **main_sp, **f_sp;
static char *top;
static int returns, stage;

static void report(const char *end, long rip, long rsp) {
  char line[200];
  const char *at = rip == 0 ? "0" : "code";
  int n = snprintf(line, sizeof line, "\"f\":\"%s\",\"end\":\"%s\",\"at\":\"%s\",\"sp\":%ld}\n",
                   stage == 0 ? "never ran" : stage == 1 ? "died in printf" : "printed",
                   end, at, ((long)top - rsp) / 8);
  _exit(write(1, line, n) != n);
}

static void crashed(int sig, siginfo_t *info, void *context) {
  (void)info;
  greg_t *r = ((ucontext_t *)context)->uc_mcontext.gregs;
  report(sig == SIGSEGV ? "SIGSEGV" : "another signal", r[REG_RIP], r[REG_RSP]);
}

static void f(void) {
  stage = 1;
  char text[8];
  snprintf(text, sizeof text, "%.1f", 1.5);
  stage = 2;
  if (!returns) swap(&f_sp, main_sp);
}

static void try(int word, int sp) {
  enum { HALF = 1 << 16 };
  top = (char *)mmap(NULL, 2 * HALF, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0) + HALF;
  mprotect(top, 4096, PROT_NONE);  // nothing above the top word can be read
  stack_t other = {.ss_sp = malloc(HALF), .ss_size = HALF};
  sigaltstack(&other, NULL);
  struct sigaction act = {.sa_sigaction = crashed, .sa_flags = SA_SIGINFO | SA_ONSTACK};
  for (int s = 1; s < 32; s++) if (s != SIGKILL && s != SIGSTOP) sigaction(s, &act, NULL);

  void **words = (void **)top;
  words[-word] = f;
  swap(&main_sp, words - sp);
  report("back in main", 1, (long)top);
}

int main(void) {
  for (returns = 0; returns < 2; returns++)
    for (int word = 1; word <= 10; word++)
      for (int sp = 1; sp <= 10; sp++) {
        printf("{\"F\":%d,\"S\":%d,\"returns\":%s,", word, sp, returns ? "true" : "false");
        fflush(stdout);
        if (fork() == 0) try(word, sp);
        wait(NULL);
      }
}
