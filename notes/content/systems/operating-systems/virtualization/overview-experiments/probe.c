// Runs the sensitive instructions of x86 from user mode and prints which ones stop.
// gcc -O1 -o probe probe.c && ./probe
#define _GNU_SOURCE
#include <setjmp.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/ucontext.h>
static sigjmp_buf env; static volatile int sig, trapno;
static void h(int s, siginfo_t *i, void *u) { sig = s; trapno = ((ucontext_t *)u)->uc_mcontext.gregs[REG_TRAPNO]; siglongjmp(env, 1); }
#define TRY(name, code) do { sig = 0; memset(b, 0, sizeof b); v = 0; \
  if (!sigsetjmp(env, 1)) { code; } \
  if (sig) printf("%-22s stops   signal %d, exception %d\n", name, sig, trapno); \
  else printf("%-22s silent  0x%llx\n", name, (unsigned long long)(v ? v : *(uint64_t *)(b + 2))); } while (0)
int main(void) {
  static unsigned char b[64]; uint64_t v; uint16_t w;
  struct sigaction sa = {0}; sa.sa_sigaction = h; sa.sa_flags = SA_SIGINFO | SA_NODEFER;
  sigaction(SIGSEGV, &sa, 0); sigaction(SIGILL, &sa, 0); sigaction(SIGBUS, &sa, 0);
  TRY("cli", asm volatile("cli"));
  TRY("sti", asm volatile("sti"));
  TRY("hlt", asm volatile("hlt"));
  TRY("mov cr3, rax", asm volatile("mov %%rax, %%cr3" ::: "memory"));
  TRY("mov rax, cr0", asm volatile("mov %%cr0, %0" : "=r"(v)));
  TRY("lgdt", asm volatile("lgdt %0" :: "m"(b)));
  TRY("pushf", asm volatile("pushfq; pop %0" : "=r"(v)));
  // clear IF in the saved flags, load them with popf, and read them again
  TRY("popf with IF = 0", asm volatile("pushfq; pop %0; and $~0x200, %0; push %0; popfq; pushfq; pop %0" : "=r"(v)::"cc"));
  TRY("sgdt", asm volatile("sgdt %0" : "=m"(b)));
  TRY("sidt", asm volatile("sidt %0" : "=m"(b)));
  TRY("sldt", asm volatile("sldt %0" : "=r"(w)); v = w);
  TRY("str", asm volatile("str %0" : "=r"(w)); v = w);
  TRY("smsw", asm volatile("smsw %0" : "=r"(v)));
  TRY("mov rax, cs", asm volatile("mov %%cs, %0" : "=r"(v)));
  TRY("lar", asm volatile("lar %1, %0" : "=r"(v) : "r"((uint64_t)0x10)));
  TRY("lsl", asm volatile("lsl %1, %0" : "=r"(v) : "r"((uint64_t)0x10)));
  TRY("verr", asm volatile("verr %1; setz %b0" : "=r"(v) : "r"((uint16_t)0x10)); v |= 0x100);
}
