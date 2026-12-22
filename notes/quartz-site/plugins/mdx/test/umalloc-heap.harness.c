// Replays random malloc/free sequences through xv6's real user/umalloc.c,
// with a stub sbrk over an mmap'd region above the static `base` (as in an
// xv6 process, where the heap lies above the bss). Prints JSON: for each
// sequence, the operations, each malloc's result in 16-byte units from the
// heap start (or null), and the sbrk calls. Built and run by
// umalloc-heap.gen.sh; see that script.
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <sys/mman.h>

#define HEAP_CAP (512 * 1024)
static char *heap0;
static long brk_off;
static long sbrk_log[64];
static int nsbrk;

char *xv6_sbrk(int n) {
  if (brk_off + n > HEAP_CAP) return (char *)-1;
  char *old = heap0 + brk_off;
  brk_off += n;
  sbrk_log[nsbrk++] = n;
  return old;
}

#define malloc xmalloc
#define free xfree
#include "umalloc.c"
#undef malloc
#undef free

static uint64_t s = 88172645463325252ull;
static uint64_t rnd(void) { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return s; }

int main(void) {
  heap0 = mmap((void *)0x7e0000000000ull, HEAP_CAP, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_FIXED_NOREPLACE, -1, 0);
  if (heap0 == MAP_FAILED || (char *)heap0 <= (char *)&base) { fprintf(stderr, "bad heap placement\n"); return 1; }
  printf("[");
  for (int seq = 0; seq < 300; seq++) {
    // Start a fresh process: reset the allocator and the break.
    freep = 0; base.s.ptr = 0; base.s.size = 0; brk_off = 0; nsbrk = 0;
    memset(heap0, 0, HEAP_CAP);
    void *live[400]; int liveIdx[400]; int nlive = 0; int ngot = 0;
    printf("%s{\"ops\":[", seq ? "," : "");
    char res[20000]; int rl = 0; res[0] = 0;
    int nops = 10 + rnd() % 50;
    for (int k = 0; k < nops; k++) {
      int doFree = nlive > 0 && rnd() % 100 < 40;
      if (doFree) {
        int j = rnd() % nlive;
        printf("%s\"f%d\"", k ? "," : "", liveIdx[j]);
        xfree(live[j]);
        rl += sprintf(res + rl, "%s%ld", k ? "," : "", (long)(((Header *)live[j]) - (Header *)heap0));
        live[j] = live[nlive - 1]; liveIdx[j] = liveIdx[nlive - 1]; nlive--;
      } else {
        unsigned r = rnd() % 100, n;
        if (r < 30) n = rnd() % 200;
        else if (r < 75) n = 1000 + rnd() % 30000;
        else n = 40000 + rnd() % 80000;
        printf("%s%u", k ? "," : "", n);
        void *a = xmalloc(n);
        if (a) {
          rl += sprintf(res + rl, "%s%ld", k ? "," : "", (long)(((Header *)a) - (Header *)heap0));
          live[nlive] = a; liveIdx[nlive] = ngot++; nlive++;
        } else rl += sprintf(res + rl, "%snull", k ? "," : "");
      }
    }
    printf("],\"results\":[%s],\"sbrk\":[", res);
    for (int i = 0; i < nsbrk; i++) printf("%s%ld", i ? "," : "", sbrk_log[i]);
    printf("]}\n");
  }
  printf("]\n");
  return 0;
}
