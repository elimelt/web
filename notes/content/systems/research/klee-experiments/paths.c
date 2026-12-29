/* Runs expand() on every argument of N seven-bit characters and groups the
   arguments by path. The path is the list of basic blocks the compiler's
   coverage hook reports, so expand.c itself carries no instrumentation.
   Each string ends at the last byte before an unreadable page: the first read
   past its terminating zero faults, and that ends the path.

   ./paths N        one line: arguments, paths, crashing paths and arguments
   ./paths N all    also one line per path: size, crash (0/1), a member in hex
   ./paths N member one line per argument: its path's number, crash (0/1)     */
#include <setjmp.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>

void expand(const char *s, char *out);

static sigjmp_buf back;
static unsigned long long hash;
void __sanitizer_cov_trace_pc(void) {
  hash = (hash ^ (unsigned long)__builtin_return_address(0)) * 0x9e3779b97f4a7c15ull;
  hash ^= hash >> 29;
}
static void fault(int sig) { (void)sig; siglongjmp(back, 1); }

enum { SLOTS = 1 << 16 };
static struct { unsigned long long hash; long size; int used, crash; unsigned char member[8]; } table[SLOTS];
static int order[SLOTS], paths;

int main(int argc, char **argv) {
  int n = atoi(argv[1]);
  const char *mode = argc > 2 ? argv[2] : "";
  char *page = mmap(0, 8192, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  mprotect(page + 4096, 4096, PROT_NONE);
  struct sigaction on = {.sa_handler = fault, .sa_flags = SA_NODEFER};
  sigaction(SIGSEGV, &on, 0);
  static char out[4096];
  long total = 1, crashes = 0, crashing = 0;
  for (int i = 0; i < n; i++) total *= 128;
  for (long x = 0; x < total; x++) {
    char text[9] = {0};
    for (long i = n - 1, y = x; i >= 0; i--, y /= 128) text[i] = y % 128;
    char *s = page + 4096 - (strlen(text) + 1);
    strcpy(s, text);
    hash = 0;
    volatile int crash = 0;
    if (sigsetjmp(back, 0) == 0) expand(s, out); else crash = 1;
    crashes += crash;
    hash += crash;
    int h = hash % SLOTS;
    while (table[h].used && table[h].hash != hash) h = (h + 1) % SLOTS;
    if (!table[h].used) {
      table[h].used = 1; table[h].hash = hash; table[h].crash = crash;
      memcpy(table[h].member, text, 8);
      crashing += crash;
      order[paths++] = h;
    }
    table[h].size++;
    if (!strcmp(mode, "member")) {
      int p = 0;
      while (order[p] != h) p++;
      printf("%d %d\n", p, crash);
    }
  }
  if (!strcmp(mode, "all"))
    for (int p = 0; p < paths; p++) {
      printf("%ld %d ", table[order[p]].size, table[order[p]].crash);
      for (int i = 0; i < n; i++) printf("%02x", table[order[p]].member[i]);
      puts("");
    }
  if (strcmp(mode, "member"))
    printf("length %d: %ld arguments, %d paths, %ld of them crash, on %ld arguments\n", n, total, paths, crashing, crashes);
}
