// twelve.c: an ordinary program executes one x86 instruction at a time and
// prints what came of it.
//   gcc -O1 -mno-red-zone -o twelve twelve.c && ./twelve > twelve.tsv
// Each case runs in a child of its own. If the processor refuses, the handler
// reads the vector and the error code from the signal's saved context.
#define _GNU_SOURCE
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>
#include <ucontext.h>
#include <unistd.h>
#define A __asm__ volatile

static void on_fault(int sig, siginfo_t *si, void *context) {
  greg_t *g = ((ucontext_t *)context)->uc_mcontext.gregs;
  printf("vector %lld, error 0x%llx, SIG%s\n",
         g[REG_TRAPNO], g[REG_ERR], sigabbrev_np(sig));
  _exit(0);
}

static uint64_t flags(void) {
  uint64_t f;
  A("pushfq; popq %0" : "=r"(f));
  return f;
}

static int bit(uint64_t f, int n) { return f >> n & 1; }

static void hlt(void) { A("hlt"); }
static void cli(void) { A("cli"); }

static void popf_if(void) {
  uint64_t before = flags();
  uint64_t wanted = before & ~(1ul << 9);
  __asm__ volatile("pushq %0; popfq" :: "r"(wanted) : "cc");
  uint64_t after = flags();
  printf("IF was %d, asked for %d, is %d\n",
         bit(before, 9), bit(wanted, 9), bit(after, 9));
}

static void popf_iopl(void) {
  uint64_t before = flags();
  A("pushq %0; popfq" :: "r"(before | 3ul << 12) : "cc");
  printf("IOPL was %d, asked for 3, is %d\n",
         (int)(before >> 12 & 3), (int)(flags() >> 12 & 3));
}

// iretq pops rip, cs, rflags, rsp and ss.
#define RETURN_TO(cs, ss)                                               \
  A("movq %%rsp, %%rax; pushq %1; pushq %%rax; pushfq; pushq %0;"       \
    "leaq 1f(%%rip), %%rax; pushq %%rax; iretq; 1:"                     \
    :: "r"((uint64_t)(cs)), "r"((uint64_t)(ss)) : "rax", "cc", "memory")
static void iretq_3(void) { RETURN_TO(0x33, 0x2b); puts("went on"); }
static void iretq_0(void) { RETURN_TO(0x10, 0x18); puts("went on"); }

static void read_cs(void) {
  uint16_t cs;
  A("mov %%cs, %0" : "=r"(cs));
  printf("cs = 0x%x, low two bits %d\n", cs, cs & 3);
}

static void cpuid(void) {
  uint32_t a = 0, b, c = 0, d;
  A("cpuid" : "+a"(a), "=b"(b), "+c"(c), "=d"(d));
  printf("%.4s%.4s%.4s\n", (char *)&b, (char *)&d, (char *)&c);
}

static void rdmsr(void) {
  uint32_t a, d;
  A("rdmsr" : "=a"(a), "=d"(d) : "c"(0xC0000082));
  printf("0x%x%08x\n", d, a);
}

static void int3(void) { A("int3"); }
static void int14(void) { A("int $14"); }

static void load(uint64_t address) {
  printf("read 0x%x\n", *(volatile unsigned char *)address);
}
static void load_kernel(void) { load(0xffffffff81000000); }

// The rest are not among the twelve.
static void load_null(void) { load(8); }
static void load_impossible(void) { load(1ul << 63); }
static void int80(void) {
  long r;
  A("int $0x80" : "=a"(r) : "a"(20) : "memory");
  puts(r == getpid() ? "getpid answered" : "wrong answer");
}
static void sidt(void) {
  struct __attribute__((packed)) { uint16_t limit; uint64_t base; } t;
  A("sidt %0" : "=m"(t));
  printf("table at 0x%lx, limit %u\n", (unsigned long)t.base, t.limit);
}
static void in(void) {
  uint8_t a;
  A("inb $0x80, %0" : "=a"(a));
  puts("went on");
}

#define CASE(f) {#f, f}
static const struct { const char *name; void (*run)(void); } cases[] = {
  CASE(hlt), CASE(read_cs), CASE(cli), CASE(popf_if), CASE(cpuid),
  CASE(int3), CASE(int14), CASE(iretq_3), CASE(iretq_0), CASE(rdmsr),
  CASE(load_kernel), CASE(popf_iopl),
  CASE(load_null), CASE(load_impossible), CASE(int80), CASE(sidt), CASE(in),
};

int main(void) {
  setvbuf(stdout, NULL, _IONBF, 0);
  struct sigaction sa = {.sa_sigaction = on_fault, .sa_flags = SA_SIGINFO};
  sigaction(SIGSEGV, &sa, 0);
  sigaction(SIGTRAP, &sa, 0);
  for (size_t i = 0; i < sizeof cases / sizeof *cases; i++) {
    printf("%s\t", cases[i].name);
    if (!fork()) {
      cases[i].run();
      _exit(0);
    }
    int status;
    wait(&status);
    if (WIFSIGNALED(status)) printf("killed by %d\n", WTERMSIG(status));
  }
}
