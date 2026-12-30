// Runs a short program over 512 pages of anonymous memory on the real kernel
// and prints the minor faults of each step.
//   gcc -O2 step_faults.c -o step_faults && ./step_faults "r a w a"
// Steps: r, w, d (read, write, drop) with a, h or t (all pages, first half,
// second half); f forks a child; R, W, D are done by the child; F ends it.
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

enum { N = 512, PAGE = 4096 };
static char *mem;
static volatile char sink;

static long faults(void) {
  struct rusage r;
  getrusage(RUSAGE_SELF, &r);
  return r.ru_minflt;
}

static long step(char op, char range) {
  long from = range == 't' ? N / 2 : 0, to = range == 'h' ? N / 2 : N;
  long before = faults();
  if (op == 'r') for (long i = from; i < to; i++) sink += mem[i * PAGE];
  else if (op == 'w') for (long i = from; i < to; i++) mem[i * PAGE] = 1;
  else madvise(mem + from * PAGE, (to - from) * PAGE, MADV_DONTNEED);
  return faults() - before;
}

static void child(int in, int out) {
  char s[2];
  while (read(in, s, 2) == 2 && s[0] != 'x') {
    long n = step(s[0], s[1]);
    if (write(out, &n, sizeof n) != sizeof n) _exit(1);
  }
  _exit(0);
}

int main(int argc, char **argv) {
  if (argc != 2) return 2;
  mem = mmap(0, N * PAGE, PROT_READ | PROT_WRITE,
             MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(mem, N * PAGE, MADV_NOHUGEPAGE);
  int to[2], from[2];
  pid_t pid = 0;
  // Steps come in pairs of letters; blanks between them are skipped.
  char prog[256], *q = prog;
  for (char *p = argv[1]; *p && q < prog + 255; p++) if (*p != ' ') *q++ = *p;
  *q = 0;
  for (char *p = prog; p[0] && p[1]; p += 2) {
    long n = 0;
    if (p[0] == 'f') {
      if (pipe(to) || pipe(from)) return 1;
      if (!(pid = fork())) child(to[0], from[1]);
    } else if (p[0] == 'F') {
      if (write(to[1], "xx", 2) != 2) return 1;
      waitpid(pid, 0, 0);
      pid = 0;
    } else if (p[0] >= 'A' && p[0] <= 'Z') {
      char s[2] = {p[0] + 32, p[1]};
      if (write(to[1], s, 2) != 2 || read(from[0], &n, sizeof n) != sizeof n) return 1;
    } else {
      n = step(p[0], p[1]);
    }
    printf("%ld ", n);
  }
  puts("");
  if (pid) {
    if (write(to[1], "xx", 2) != 2) return 1;
    waitpid(pid, 0, 0);
  }
  return 0;
}
