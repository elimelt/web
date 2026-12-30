// Does the path through a compiled loop depend on the data?
// Runs one function on three arrays of equal length (all pass, none pass,
// mixed), one machine instruction at a time under ptrace, and compares the
// addresses it executed. Linux on x86-64.
//   cc -c -O2 loops.c && cc paths.c loops.o -o paths && ./paths
#include <signal.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/ptrace.h>
#include <sys/user.h>
#include <sys/wait.h>
#include <unistd.h>

#ifndef ELEM
#define ELEM uint64_t
#endif
enum { N = 64 };

ELEM sum_if(const ELEM *, size_t, ELEM);
uint64_t sum_mask(const uint64_t *, size_t, uint64_t);
size_t keep_if(const uint64_t *, size_t, uint64_t, uint64_t *);
size_t keep_always(const uint64_t *, size_t, uint64_t, uint64_t *);

static ELEM elems[N];
static uint64_t words[N], out[N];
static volatile double sink;

static void run(int which) {
  switch (which) {
    case 0: sink = (double)sum_if(elems, N, 100); break;
    case 1: sink = (double)sum_mask(words, N, 100); break;
    case 2: sink = (double)keep_if(words, N, 100, out); break;
    case 3: sink = (double)keep_always(words, N, 100, out); break;
  }
}

typedef struct { uint64_t hash; long steps; } Path;

static Path trace(int which, uint64_t pattern) {
  for (int i = 0; i < N; i++) {
    words[i] = (pattern >> i & 1) ? 1 + i : 200 + i;
    elems[i] = (ELEM)words[i];
  }
  pid_t child = fork();
  if (child == 0) {
    ptrace(PTRACE_TRACEME, 0, 0, 0);
    raise(SIGSTOP);
    run(which);
    __asm__ volatile("int3");
    _exit(0);
  }
  int status;
  waitpid(child, &status, 0);
  Path p = {14695981039346656037u, 0};
  for (;;) {
    ptrace(PTRACE_SINGLESTEP, child, 0, 0);
    waitpid(child, &status, 0);
    if (!WIFSTOPPED(status)) break;
    struct user_regs_struct r;
    ptrace(PTRACE_GETREGS, child, 0, &r);
    uint16_t next = (uint16_t)ptrace(PTRACE_PEEKTEXT, child, r.rip, 0);
    p.hash = (p.hash ^ r.rip) * 1099511628211u;
    p.steps++;
    if ((next & 0xff) == 0xcc) break;
  }
  ptrace(PTRACE_KILL, child, 0, 0);
  waitpid(child, &status, 0);
  return p;
}

int main(void) {
  static const char *names[] = {"sum_if", "sum_mask", "keep_if", "keep_always"};
  printf("{");
  for (int f = 0; f < 4; f++) {
    Path all = trace(f, ~0ull), none = trace(f, 0),
         mixed = trace(f, 0x9f3a5c7112e4b86dull);
    int same = all.hash == none.hash && none.hash == mixed.hash;
    printf("%s\"%s\": {\"branch\": %s, \"steps\": [%ld, %ld, %ld]}",
           f ? ", " : "", names[f], same ? "false" : "true",
           all.steps, none.steps, mixed.steps);
  }
  printf("}\n");
}
