// countcpuid PROGRAM ARGS...: single-steps a program from exec to exit and counts the cpuid instructions it executes.
#include <stdio.h>
#include <sys/ptrace.h>
#include <sys/user.h>
#include <sys/wait.h>
#include <unistd.h>
int main(int c, char **v) {
  pid_t p = fork(); if (!p) { ptrace(PTRACE_TRACEME, 0, 0, 0); execvp(v[1], v + 1); _exit(127); }
  int st; long steps = 0, n = 0; waitpid(p, &st, 0);
  while (!WIFEXITED(st)) {
    struct user_regs_struct r; ptrace(PTRACE_GETREGS, p, 0, &r);
    if ((ptrace(PTRACE_PEEKTEXT, p, r.rip, 0) & 0xffff) == 0xa20f) { n++; fprintf(stderr, "leaf %llx.%llx\n", r.rax & 0xffffffff, r.rcx & 0xffffffff); }
    steps++; if (ptrace(PTRACE_SINGLESTEP, p, 0, 0) < 0) break; waitpid(p, &st, 0);
  }
  printf("%s: %ld instructions, %ld of them cpuid\n", v[1], steps, n);
}
