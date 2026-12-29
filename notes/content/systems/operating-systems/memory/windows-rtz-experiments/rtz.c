// Three patches and four fixes, tried in one process.
// A timer signal plays the interrupt. Linux saves the registers
// before the handler and restores them after it, so a handler that
// writes to the saved copy behaves as if nobody had saved them.
#define _GNU_SOURCE
#include <emmintrin.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <ucontext.h>

#define NO_SSE __attribute__((noinline, target("general-regs-only")))
enum { SIZE = 4096, INTERRUPTS = 10000 };

static int wide, unsaved, driver;       // the three patches
static int reload, block, polite;       // three of the fixes
static char packet[33] = "network packet payload, 32 bytes";
static char queue[32];

// RtlZeroMemory, eight bytes at a time and sixteen at a time.
void zero8(char *p, long n), zero16(char *p, long n);
void zero16_reload(char *p, long n);
__asm__(
"zero8: xor %eax, %eax\n"
"1: mov %rax, (%rdi)\n add $8, %rdi\n sub $8, %rsi\n jnz 1b\n ret\n"

".globl loop_a, loop_b\n"
"zero16: pxor %xmm0, %xmm0\n"
"loop_a:\n"
"  movdqu %xmm0, (%rdi)\n"
"  add $16, %rdi\n"
"  sub $16, %rsi\n"
"  jnz loop_a\n"
"  ret\n"

"zero16_reload:\n"
"loop_b:\n"
"  pxor %xmm0, %xmm0\n"
"  movdqu %xmm0, (%rdi)\n"
"  add $16, %rdi\n"
"  sub $16, %rsi\n"
"  jnz loop_b\n"
"  ret\n");
extern char loop_a[], loop_b[];

// RtlCopyMemory for 32 bytes, in the same two widths.
static inline void copy8(char *to, const char *from) {
  __asm__ volatile(
      "mov (%1), %%rax\n mov %%rax, (%0)\n"
      "mov 8(%1), %%rax\n mov %%rax, 8(%0)\n"
      "mov 16(%1), %%rax\n mov %%rax, 16(%0)\n"
      "mov 24(%1), %%rax\n mov %%rax, 24(%0)\n"
      :: "r"(to), "r"(from) : "rax", "memory");
}
static inline void copy16(char *to, const char *from) {
  __asm__ volatile(
      "movdqu (%1), %%xmm0\n movdqu %%xmm0, (%0)\n"
      "movdqu 16(%1), %%xmm0\n movdqu %%xmm0, 16(%0)\n"
      :: "r"(to), "r"(from) : "memory");
}
#define LOAD(m) __asm__ volatile("movdqu %0, %%xmm0" ::"m"(*(char(*)[16])(m)))
#define STORE(m) __asm__ volatile("movdqu %%xmm0, %0" : "=m"(*(char(*)[16])(m)))

static volatile long fired;
static volatile intptr_t at;            // address the interrupt stopped at

NO_SSE static void interrupt(int sig, siginfo_t *info, void *u) {
  mcontext_t *cpu = &((ucontext_t *)u)->uc_mcontext;
  void *saved = &cpu->fpregs->_xmm[0];
  char mine[16];
  if (unsaved) LOAD(saved);             // as the program left it
  if (driver) {
    if (polite) STORE(mine);
    if (wide) copy16(queue, packet);
    else copy8(queue, packet);
    if (polite) LOAD(mine);
  }
  if (unsaved) STORE(saved);            // nobody puts it back
  fired++;
  at = cpu->gregs[REG_RIP];
}

// Blocks of 16 bytes that aren't zero.
NO_SSE static int damaged(const char *p) {
  int k = 0;
  for (int i = 0; i < SIZE; i += 16)
    k += (*(uint64_t *)(p + i) | *(uint64_t *)(p + i + 8)) != 0;
  return k;
}

// An ordinary program: no kernel code, only a sum.
__attribute__((noinline)) static double sum(const double *a, long n) {
  double s = 0;
  for (long i = 0; i < n; i++) s += a[i];
  return s;
}
NO_SSE static int same(const double *a, const double *b) {
  return *(uint64_t *)a == *(uint64_t *)b;
}

static void one(int id, const char *what) {
  char *page = aligned_alloc(SIZE, SIZE);
  static double ones[512];
  const double want = 512;
  volatile double got;
  for (int i = 0; i < 512; i++) ones[i] = 1;
  sigset_t alarm;
  sigemptyset(&alarm);
  sigaddset(&alarm, SIGALRM);

  long landed[5] = {0}, hurt[5] = {0}, one_block[5] = {0};
  long bad = 0, inside = 0, wrong = 0, zeroings = 0, sums = 0;
  const char *loop = reload ? loop_b : loop_a;
  static const int off_a[] = {0, 4, 8, 12};
  static const int off_b[] = {0, 4, 8, 12, 16};
  const int *off = reload ? off_b : off_a, steps = reload ? 5 : 4;

  for (fired = 0; fired < INTERRUPTS; zeroings++) {
    memset(page, 0xee, SIZE);
    at = 0;
    if (block) sigprocmask(SIG_BLOCK, &alarm, 0);
    if (!wide) zero8(page, SIZE);
    else if (reload) zero16_reload(page, SIZE);
    else zero16(page, SIZE);
    intptr_t hit = at;
    if (block) sigprocmask(SIG_UNBLOCK, &alarm, 0);
    int k = damaged(page);
    bad += k > 0;
    for (int i = 0; wide && i < steps; i++)
      if (hit == (intptr_t)loop + off[i]) {
        inside++, landed[i]++, hurt[i] += k > 0, one_block[i] += k == 1;
      }
  }
  for (fired = 0; fired < INTERRUPTS; sums++) {
    got = sum(ones, 512);
    wrong += !same((double *)&got, &want);
  }
  printf("{\"run\":%d,\"case\":\"%s\",\"wide\":%d,\"unsaved\":%d,\"driver\":%d,"
         "\"interrupts\":%d,\"zeroings\":%ld,\"damaged\":%ld,\"in_loop\":%ld",
         id, what, wide, unsaved, driver, INTERRUPTS, zeroings, bad, inside);
  const char *name[] = {"landed", "hurt", "one_block"};
  long *v[] = {landed, hurt, one_block};
  for (int j = 0; j < 3; j++) {
    printf(",\"%s\":[", name[j]);
    for (int i = 0; i < steps; i++) printf("%s%ld", i ? "," : "", v[j][i]);
    printf("]");
  }
  printf(",\"sums\":%ld,\"wrong_sums\":%ld}\n", sums, wrong);
  fflush(stdout);
  free(page);
}

// The first damaged page, as the assertion would find it.
static void dump(void) {
  char *page = aligned_alloc(SIZE, SIZE);
  int first = 0;
  for (;; first = 0) {
    memset(page, 0xee, SIZE);
    zero16(page, SIZE);
    while (first < SIZE && !page[first]) first++;
    if (first >= 64 && first < SIZE - 64) break;
  }
  for (int row = first - 32; row < first + 48; row += 16) {
    printf("%04x  ", row);
    for (int i = 0; i < 16; i++) putchar(page[row + i] ? page[row + i] : '.');
    printf(" ");
    for (int i = 0; i < 16; i++)
      printf("%s%02x", i % 4 ? "" : " ", page[row + i] & 255);
    puts("");
  }
  int last = SIZE;
  while (!page[last - 1]) last--;
  printf("first nonzero byte %d, last %d\n", first, last - 1);
}

// rtz CASE RUN: cases 0 to 7 are the patches, one bit each;
// 8 to 11 are the fixes, with all three patches in.
int main(int argc, char **argv) {
  int which = argc > 1 ? atoi(argv[1]) : 7, run = argc > 2 ? atoi(argv[2]) : 1;
  int all = which > 7;
  wide = all || which & 1, unsaved = all || which & 2, driver = all || which & 4;
  reload = which == 8, block = which == 9, polite = which == 10;
  if (which == 11) unsaved = 0;
  static const char *fix[] = {"reload", "block", "polite", "entry"};

  struct sigaction sa = {.sa_sigaction = interrupt,
                         .sa_flags = SA_SIGINFO | SA_RESTART};
  sigaction(SIGALRM, &sa, 0);
  struct itimerval every = {{0, 100}, {0, 100}};
  setitimer(ITIMER_REAL, &every, 0);
  if (which == 7 && run == 0) dump();
  else one(run, all ? fix[which - 8] : "patches");
}
