// One critical section under three software hypervisors: trap-and-emulate, a binary translator, and a guest
// rewritten in Xen's manner. For each point where an interrupt can arrive: where does the guest get it, and
// how often did the hypervisor have to be entered? A breakpoint planted in the guest stands in for the arrival.
// gcc -O1 -no-pie -mno-red-zone -o ways ways.c && ./ways >> ways.jsonl      (the hardware's row comes from ways-kvm.c)
#define _GNU_SOURCE
#include <asm/prctl.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/ucontext.h>
#include <unistd.h>

// The hypervisor's record of the guest. The guest's code reaches it through %gs when it has been given that right.
static struct { volatile unsigned char iflag, pending, mask, landed; } vm __attribute__((aligned(8)));
#define IFLAG 0
#define PENDING 1
#define MASK 2
#define LANDED 3
_Static_assert(sizeof vm == 4, "offsets");

enum { STEPS = 7, NEVER = 255 };  // six instructions and the work after them
static int stops;
static unsigned char *at[STEPS], *planted, planted_byte;
long shared_word __asm__("shared_word");

#define AT "661: .pushsection .data; .quad 661b; .popsection\n"
#define TABLE(name) ".pushsection .data; .balign 8; " name ":; .popsection\n"
// "ud2" ends a guest. The guests are entered by jumping there and left from the signal handler.
__asm__(
    ".text\n"
    TABLE("t_popf") "g_popf:"
    AT "pushfq\n" AT "pop %rax\n" AT "cli\n" AT "mov %rbx, shared_word\n" AT "push %rax\n" AT "popfq\n"
    AT "nop; nop; ud2\n e_popf:\n"
    TABLE("t_sti") "g_sti:"
    AT "pushfq\n" AT "pop %rax\n" AT "cli\n" AT "mov %rbx, shared_word\n" AT "test $2, %ah; jz 1f\n" AT "sti\n"
    "1:" AT "nop; nop; ud2\n e_sti:\n"
    // The guest's source changed as Linux does under Xen: a byte shared with the hypervisor, 1 = masked.
    TABLE("t_xen") "g_xen:"
    AT "testb $0xff, %gs:2; setz %ah\n" AT "add %ah, %ah\n" AT "movb $1, %gs:2\n" AT "mov %rbx, shared_word\n"
    AT "test $2, %ah; jz 1f\n" AT "movb $0, %gs:2; testb $0xff, %gs:1; jz 1f; int $0x82\n"
    "1:" AT "nop; nop; ud2\n");
extern unsigned char g_popf[], e_popf[], g_sti[], e_sti[], g_xen[];
extern unsigned char *t_popf[], *t_sti[], *t_xen[];

static unsigned char tc[4096] __attribute__((aligned(4096)));  // the translation cache

// Copies harmless instructions and replaces the ones that touch the interrupt flag.
static void translate(const unsigned char *p, const unsigned char *end) {
  unsigned char *o = tc, *jz = 0;
  const unsigned char *target = 0;
  int step = 0;
#define EMIT(...) do { static const unsigned char c[] = {__VA_ARGS__}; memcpy(o, c, sizeof c); o += sizeof c; } while (0)
#define GS(x) 0x25, x, 0, 0, 0
  while (p < end) {
    if (p == target) *(int *)(jz - 4) = o - jz;
    if (step < STEPS && !(p[0] == 0x74)) at[step++] = o;
    switch (*p) {
    case 0x9c:                                     // pushf: the real flags with the guest's IF in place of ours
      EMIT(0x9c, 0x9c, 0x48, 0x0f, 0xba, 0x74, 0x24, 8, 9);          // pushfq; pushfq; btr $9, 8(%rsp)
      EMIT(0x65, 0x80, 0x3c, GS(IFLAG), 0, 0x74, 7);                // cmpb $0, %gs:IFLAG; je +7
      EMIT(0x48, 0x0f, 0xba, 0x6c, 0x24, 8, 9, 0x9d);                // bts $9, 8(%rsp); popfq
      p++; break;
    case 0xfa:                                     // cli: a store
      EMIT(0x65, 0xc6, 0x04, GS(IFLAG), 0);
      p++; break;
    case 0x9d:                                     // popf: a store, and a look at what is waiting
      EMIT(0xf6, 0x44, 0x24, 1, 2, 0x65, 0x0f, 0x95, 0x04, GS(IFLAG));  // testb $2, 1(%rsp); setnz %gs:IFLAG
      EMIT(0x9d);
      goto look;
    case 0xfb:                                     // sti: the same
      EMIT(0x65, 0xc6, 0x04, GS(IFLAG), 1);
    look:                                          // is an interrupt waiting, and may the guest have it? then no trap is needed
      EMIT(0x9c, 0x65, 0x80, 0x3c, GS(IFLAG), 0, 0x74, 29);                  // pushfq; cmpb $0, %gs:IFLAG; je done
      EMIT(0x65, 0x80, 0x3c, GS(PENDING), 0, 0x74, 18);                      // cmpb $0, %gs:PENDING; je done
      EMIT(0x65, 0xc6, 0x04, GS(PENDING), 0, 0x65, 0xc6, 0x04, GS(LANDED), 6);   // deliver
      EMIT(0x9d);                                                            // done: popfq
      p++; break;
    case 0x74:                                     // jz over the sti
      target = p + 2 + (signed char)p[1];
      EMIT(0x0f, 0x84, 0, 0, 0, 0); jz = o;
      p += 2; break;
    case 0x58: case 0x50: case 0x90: *o++ = *p++; break;
    case 0xf6: memcpy(o, p, 3); o += 3; p += 3; break;             // test $2, %ah
    case 0x48: memcpy(o, p, 8); o += 8; p += 8; break;             // mov %rbx, shared_word
    case 0x0f: memcpy(o, p, 2); o += 2; p += 2; break;             // ud2
    default: fprintf(stderr, "can't translate %02x\n", *p); _exit(1);
    }
  }
}

static int xen_way;
static void hand_over(unsigned char *next) {
  int allowed = xen_way ? !vm.mask : vm.iflag;
  if (!vm.pending || !allowed) return;
  vm.pending = 0;
  int s = 0;
  while (s < STEPS - 1 && at[s] < next) s++;
  vm.landed = s;
}

static void *resume_sp, *resume_ip;
static void stopped(int sig, siginfo_t *i, void *u) {
  greg_t *reg = ((ucontext_t *)u)->uc_mcontext.gregs;
  unsigned char *next = (unsigned char *)reg[REG_RIP];
  if (sig == SIGTRAP) {                            // the interrupt arrives: it always enters the hypervisor
    *--next = planted_byte;
    vm.pending = 1, stops++;
  } else if (*next == 0xfa) next++, vm.iflag = 0, stops++;
  else if (*next == 0xfb) next++, vm.iflag = 1, stops++;
  else if (!memcmp(next, "\xcd\x82", 2)) next += 2, stops++;      // a hypercall, as 32-bit Xen made them
  else if (!memcmp(next, "\x0f\x0b", 2)) { reg[REG_RIP] = (greg_t)resume_ip; reg[REG_RSP] = (greg_t)resume_sp; return; }
  else { fprintf(stderr, "signal %d at %p: %02x\n", sig, next, *next); _exit(1); }
  reg[REG_RIP] = (greg_t)next;
  hand_over(next);
}

static void run(const char *way, const char *restore, unsigned char *code, unsigned char **where, int k) {
  if (where) memcpy(at, where, sizeof at);
  vm.iflag = 1, vm.pending = 0, vm.mask = 0, vm.landed = NEVER, stops = 0;
  xen_way = !strcmp(way, "xen");
  if (k < STEPS) planted = at[k], planted_byte = *planted, *planted = 0xcc;
  asm volatile("mov %%rsp, %0; lea 1f(%%rip), %%rax; mov %%rax, %1; sub $256, %%rsp; jmp *%2; 1:"
               : "=m"(resume_sp), "=m"(resume_ip) : "r"(code) : "rax", "cc", "memory");
  printf("{\"way\":\"%s\",\"restore\":\"%s\",\"arrives\":%s,\"lands\":", way, restore, k < STEPS ? (char[]){'0' + k, 0} : "null");
  if (vm.landed == NEVER) printf("null"); else printf("%d", vm.landed);
  printf(",\"stops\":%d}\n", stops);
}

int main(int argc, char **argv) {
  if (argc > 1) return translate(g_popf, e_popf), fwrite(tc, 1, sizeof tc, stdout), 0;   // ./ways code | objdump ...
  struct sigaction sa = {.sa_sigaction = stopped, .sa_flags = SA_SIGINFO};
  int sigs[] = {SIGSEGV, SIGTRAP, SIGILL};
  for (int i = 0; i < 3; i++) sigaction(sigs[i], &sa, 0);
  syscall(SYS_arch_prctl, ARCH_SET_GS, &vm);
  unsigned long page = (unsigned long)g_popf & ~4095ul;
  mprotect((void *)page, 8192, PROT_READ | PROT_WRITE | PROT_EXEC);
  mprotect(tc, sizeof tc, PROT_READ | PROT_WRITE | PROT_EXEC);
  setvbuf(stdout, 0, _IONBF, 0);
  for (int k = 0; k <= STEPS; k++) {
    run("trap", "popf", g_popf, t_popf, k);
    run("trap", "sti", g_sti, t_sti, k);
    translate(g_popf, e_popf), run("translated", "popf", tc, 0, k);
    translate(g_sti, e_sti), run("translated", "sti", tc, 0, k);
    run("xen", "store", g_xen, t_xen, k);
  }
}
