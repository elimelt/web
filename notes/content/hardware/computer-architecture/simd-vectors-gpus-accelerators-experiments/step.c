// step <loop> <n> <indexes of elements that take the else, comma separated>
// Runs one loop of choose.c under ptrace, one instruction at a time, checks its
// answers and prints the address of every instruction executed inside it.
#include "choose.h"
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ptrace.h>
#include <sys/user.h>
#include <sys/wait.h>
#include <unistd.h>

static struct { const char *name; loop_fn *fn; } loops[] = {
    {"avx2", choose_avx2},     {"avx2_test", choose_avx2_test},
    {"avx512", choose_avx512}, {"avx512_test", choose_avx512_test}};

int main(int argc, char **argv) {
  if (argc != 4) return 2;
  loop_fn *fn = NULL;
  for (int i = 0; i < 4; i++) if (!strcmp(argv[1], loops[i].name)) fn = loops[i].fn;
  size_t n = strtoul(argv[2], NULL, 10);
  if (!fn || n > 64) return 2;
  int a[64], b[64], c[64], want[64];
  for (int i = 0; i < 64; i++) a[i] = -1 - i, b[i] = 1000 + 7 * i;
  for (char *s = strtok(argv[3], ","); s; s = strtok(NULL, ",")) a[atoi(s) & 63] = 100;
  for (int i = 0; i < 64; i++) want[i] = a[i] < 0 ? a[i] + b[i] : a[i] - b[i];

  pid_t child = fork();
  if (child == 0) {
    ptrace(PTRACE_TRACEME, 0, 0, 0);
    raise(SIGSTOP);
    fn(c, a, b, 0, n);
    raise(SIGUSR1);
    _exit(memcmp(c, want, n * sizeof *c) != 0);
  }
  int status;
  waitpid(child, &status, 0);
  for (;;) {
    ptrace(PTRACE_SINGLESTEP, child, 0, 0);
    waitpid(child, &status, 0);
    if (!WIFSTOPPED(status) || WSTOPSIG(status) == SIGUSR1) break;
    struct user_regs_struct r;
    ptrace(PTRACE_GETREGS, child, 0, &r);
    printf("%llx\n", r.rip);
  }
  ptrace(PTRACE_CONT, child, 0, 0);
  waitpid(child, &status, 0);
  return WIFEXITED(status) ? WEXITSTATUS(status) : 3;
}
