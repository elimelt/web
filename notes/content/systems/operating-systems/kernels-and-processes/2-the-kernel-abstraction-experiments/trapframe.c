// trapframe.c: record the register state Linux saves on two kinds of entry
// to the kernel on x86-64, as user space can observe it.
//
//   gcc -O2 -o trapframe trapframe.c && ./trapframe > trapframe.json
//
// 1. System call. A child stops at the entry to getpid (PTRACE_SYSCALL);
//    the parent reads the child's struct pt_regs with PTRACE_GETREGS, at the
//    entry stop and at the exit stop. The child also records RCX and R11 as
//    the SYSCALL instruction left them after the kernel returned.
// 2. Page fault. A store to a read-only page raises #PF; the kernel delivers
//    SIGSEGV, and the handler reads the saved state from its ucontext (which
//    the kernel copied from pt_regs, adding the trap number, error code and
//    CR2), makes the page writable, and returns so that the store re-executes.
#define _GNU_SOURCE
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/ptrace.h>
#include <sys/syscall.h>
#include <sys/user.h>
#include <sys/wait.h>
#include <ucontext.h>
#include <unistd.h>

extern char after_syscall[], fault_insn[];

static void child_syscall(int pipefd) {
  unsigned long rax, rcx, r11, flags_before;
  ptrace(PTRACE_TRACEME, 0, 0, 0);
  raise(SIGSTOP);
  __asm__ volatile(
      "pushfq\n\tpopq %[fl]\n\t"
      "movq %[nr], %%rax\n\t"
      "syscall\n"
      "after_syscall:\n\t"
      : "=a"(rax), "=c"(rcx), "=r"(r11), [fl] "=&r"(flags_before)
      : [nr] "i"(SYS_getpid)
      : "memory");
  // r11 was named as an output via a generic register; read it explicitly.
  __asm__ volatile("movq %%r11, %0" : "=r"(r11));
  unsigned long out[4] = {rax, rcx, r11, flags_before};
  if (write(pipefd, out, sizeof out) != sizeof out) _exit(1);
  _exit(0);
}

static void dump_regs(const char *name, const struct user_regs_struct *r, int last) {
  printf("    \"%s\": {\"orig_rax\": %lld, \"rax\": %lld, \"rip\": \"0x%llx\", "
         "\"rcx\": \"0x%llx\", \"r11\": \"0x%llx\", \"eflags\": \"0x%llx\", "
         "\"cs\": \"0x%llx\", \"ss\": \"0x%llx\", \"rsp\": \"0x%llx\"}%s\n",
         name, (long long)r->orig_rax, (long long)r->rax, r->rip, r->rcx, r->r11,
         r->eflags, r->cs, r->ss, r->rsp, last ? "" : ",");
}

static void record_syscall(void) {
  int pfd[2];
  if (pipe(pfd)) abort();
  pid_t pid = fork();
  if (pid == 0) { close(pfd[0]); child_syscall(pfd[1]); }
  close(pfd[1]);
  int st;
  waitpid(pid, &st, 0);  // SIGSTOP
  struct user_regs_struct entry = {0}, exitr = {0};
  int stops = 0;
  for (;;) {
    ptrace(PTRACE_SYSCALL, pid, 0, 0);
    if (waitpid(pid, &st, 0) < 0 || WIFEXITED(st)) break;
    struct user_regs_struct r;
    ptrace(PTRACE_GETREGS, pid, 0, &r);
    if (r.orig_rax == SYS_getpid) {
      if (stops++ == 0) entry = r; else { exitr = r; break; }
    }
  }
  ptrace(PTRACE_CONT, pid, 0, 0);
  unsigned long out[4];
  if (read(pfd[0], out, sizeof out) != sizeof out) abort();
  waitpid(pid, &st, 0);
  printf("  \"syscall\": {\n    \"pid\": %d,\n    \"after_syscall_label\": \"0x%lx\",\n", pid,
         (unsigned long)after_syscall);
  printf("    \"user_after\": {\"rax\": %ld, \"rcx\": \"0x%lx\", \"r11\": \"0x%lx\", \"rflags_before\": \"0x%lx\"},\n",
         out[0], out[1], out[2], out[3]);
  dump_regs("entry_stop", &entry, 0);
  dump_regs("exit_stop", &exitr, 1);
  printf("  },\n");
}

static char *page;
static volatile int handled;
static greg_t g[NGREG];
static unsigned long handler_rsp, uc_addr, frame_bytes, fpregs_addr;

static void on_segv(int sig, siginfo_t *si, void *vctx) {
  (void)sig;
  ucontext_t *uc = vctx;
  memcpy(g, uc->uc_mcontext.gregs, sizeof g);
  unsigned long sp;
  __asm__ volatile("movq %%rsp, %0" : "=r"(sp));
  handler_rsp = sp;
  uc_addr = (unsigned long)uc;
  fpregs_addr = (unsigned long)uc->uc_mcontext.fpregs;
  frame_bytes = (unsigned long)g[REG_RSP] - (unsigned long)uc;
  (void)si;
  mprotect(page, 4096, PROT_READ | PROT_WRITE);
  handled++;
}

static void record_fault(void) {
  page = mmap(NULL, 4096, PROT_READ, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  // Read it once so a present, read-only PTE (the shared zero page) maps it;
  // the store below then faults on protection, not on a missing page.
  volatile char first = page[0];
  (void)first;
  struct sigaction sa = {0};
  sa.sa_sigaction = on_segv;
  sa.sa_flags = SA_SIGINFO;
  sigaction(SIGSEGV, &sa, NULL);
  unsigned long rsp_before;
  __asm__ volatile(
      "movq %%rsp, %[sp]\n\t"
      "fault_insn:\n\t"
      "movb $42, (%[p])\n\t"
      : [sp] "=&r"(rsp_before)
      : [p] "r"(page)
      : "memory");
  unsigned long csgsfs = (unsigned long)g[REG_CSGSFS];
  printf("  \"fault\": {\n");
  printf("    \"page\": \"0x%lx\", \"fault_insn_label\": \"0x%lx\", \"rsp_before\": \"0x%lx\",\n",
         (unsigned long)page, (unsigned long)fault_insn, rsp_before);
  printf("    \"ucontext\": {\"trapno\": %lld, \"err\": \"0x%llx\", \"cr2\": \"0x%llx\", "
         "\"rip\": \"0x%llx\", \"rsp\": \"0x%llx\", \"eflags\": \"0x%llx\", \"cs\": \"0x%lx\"},\n",
         (long long)g[REG_TRAPNO], (unsigned long long)g[REG_ERR], (unsigned long long)g[REG_CR2],
         (unsigned long long)g[REG_RIP], (unsigned long long)g[REG_RSP],
         (unsigned long long)g[REG_EFL], csgsfs & 0xffff);
  printf("    \"handler_rsp\": \"0x%lx\", \"ucontext_addr\": \"0x%lx\", \"fpregs_addr\": \"0x%lx\", \"frame_bytes_below_rsp\": %lu,\n",
         handler_rsp, uc_addr, fpregs_addr, frame_bytes);
  printf("    \"handled\": %d, \"byte_after_retry\": %d\n  }\n", handled, page[0]);
}

int main(void) {
  printf("{\n");
  record_syscall();
  record_fault();
  printf("}\n");
  return 0;
}
