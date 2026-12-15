// Per-system-call cost of seccomp filtering on Linux 6.18.
//
//   bench none ITER
//   bench linear N ITER        arch check, N non-matching comparisons, then getpid -> ALLOW
//   bench linear_nc N ITER     the same filter with a load of args[0] first, which the
//                              kernel's action cache cannot emulate, so the filter runs
//   bench stack K ITER         K stacked filters, each RET_ALLOW (cacheable)
//   bench stack_nc K ITER      K stacked filters, each "ld args[0]; ret ALLOW"
//   bench docker OPT ITER      Docker's default profile via libseccomp, optimize level
//                              OPT (1 = linear, 2 = binary tree); times getpid (cacheable)
//   bench docker_arg OPT ITER  the same profile; times personality(0xffffffff), whose
//                              rules compare arguments, so the filter runs
//   bench notif ITER           getpid answered by a supervisor through SECCOMP_RET_USER_NOTIF
//   bench ptrace ITER          getpid in a child stopped at entry and exit by PTRACE_SYSCALL
//
// Prints one JSON object: ns per call, filter instruction counts.
#define _GNU_SOURCE
#include <errno.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <pthread.h>
#include <sched.h>
#include <seccomp.h>
#include <signal.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/personality.h>
#include <sys/prctl.h>
#include <sys/ptrace.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
static void pin(int cpu) { cpu_set_t s; CPU_ZERO(&s); CPU_SET(cpu, &s); sched_setaffinity(0, sizeof s, &s); }
static int install(struct sock_filter *f, int len, unsigned flags) {
  struct sock_fprog p = {.len = (unsigned short)len, .filter = f};
  return syscall(SYS_seccomp, SECCOMP_SET_MODE_FILTER, flags, &p);
}
static void die(const char *m) { perror(m); exit(1); }

#define LD(off) (struct sock_filter)BPF_STMT(BPF_LD | BPF_W | BPF_ABS, (off))
#define RET(k) (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, (k))
#define JEQ(k, t, f) (struct sock_filter)BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, (k), (t), (f))

// arch check, optional args[0] load, nr load, n decoys, getpid, default
static int linear(struct sock_filter *f, int n, int noncache) {
  int i = 0;
  f[i++] = LD(offsetof(struct seccomp_data, arch));
  f[i++] = JEQ(AUDIT_ARCH_X86_64, 1, 0);
  f[i++] = RET(SECCOMP_RET_KILL_PROCESS);
  if (noncache) f[i++] = LD(offsetof(struct seccomp_data, args[0]));
  f[i++] = LD(offsetof(struct seccomp_data, nr));
  for (int k = 0; k < n; k++) f[i++] = JEQ(100000 + k, 0, 0);  // never matches
  f[i++] = JEQ(SYS_getpid, 0, 1);
  f[i++] = RET(SECCOMP_RET_ALLOW);
  f[i++] = RET(SECCOMP_RET_ALLOW); // everything else allowed too, so the harness runs
  return i;
}

static void rule(scmp_filter_ctx ctx, uint32_t act, const char *name, unsigned n, ...) {
  int nr = seccomp_syscall_resolve_name(name);
  if (nr == __NR_SCMP_ERROR) return;  // not on this arch
  struct scmp_arg_cmp c[6];
  va_list ap; va_start(ap, n);
  for (unsigned i = 0; i < n; i++) c[i] = va_arg(ap, struct scmp_arg_cmp);
  va_end(ap);
  int rc = seccomp_rule_add_array(ctx, act, nr, n, c);
  if (rc && rc != -EEXIST) { fprintf(stderr, "%s: %s\n", name, strerror(-rc)); }
}
#include "docker_rules.h"

static long loop_getpid(long iter) { long s = 0; for (long i = 0; i < iter; i++) s += syscall(SYS_getpid); return s; }

static int notif_fd, sup_cpu = 3;
static void *supervisor(void *arg) {
  (void)arg; pin(sup_cpu);
  struct seccomp_notif *req = calloc(1, 4096); struct seccomp_notif_resp *resp = calloc(1, 4096);
  for (;;) {
    memset(req, 0, sizeof *req);
    if (ioctl(notif_fd, SECCOMP_IOCTL_NOTIF_RECV, req) < 0) { if (errno == EINTR) continue; return NULL; }
    resp->id = req->id; resp->error = 0; resp->val = 4242; resp->flags = 0;
    ioctl(notif_fd, SECCOMP_IOCTL_NOTIF_SEND, resp);
  }
}

int main(int argc, char **argv) {
  if (argc < 3) return 2;
  const char *mode = argv[1];
  long param = argc > 3 ? atol(argv[2]) : 0;
  long iter = atol(argv[argc - 1]);
  pin(1);
  prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
  int insns = 0, executed = 0, filters = 0;
  static struct sock_filter f[5000];
  if (!strcmp(mode, "linear") || !strcmp(mode, "linear_nc")) {
    int nc = !strcmp(mode, "linear_nc");
    insns = linear(f, param, nc);
    executed = 3 + nc + 1 + (int)param + 2;
    if (install(f, insns, 0)) die("install");
    filters = 1;
  } else if (!strcmp(mode, "stack") || !strcmp(mode, "stack_nc")) {
    int nc = !strcmp(mode, "stack_nc");
    struct sock_filter one[] = {BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, args[0])), BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW)};
    for (long k = 0; k < param; k++) if (install(nc ? one : one + 1, nc ? 2 : 1, 0)) die("install");
    insns = nc ? 2 : 1; executed = (int)param * insns; filters = (int)param;
  } else if (!strcmp(mode, "docker") || !strcmp(mode, "docker_arg")) {
    scmp_filter_ctx ctx = seccomp_init(SCMP_ACT_ERRNO(EPERM));
    seccomp_attr_set(ctx, SCMP_FLTATR_CTL_OPTIMIZE, (uint32_t)param);
    add_docker_rules(ctx);
    // the harness itself needs nothing beyond the profile
    FILE *tf = tmpfile(); seccomp_export_bpf(ctx, fileno(tf));
    insns = (int)(ftell(tf) ? ftell(tf) : lseek(fileno(tf), 0, SEEK_END)) / (int)sizeof(struct sock_filter);
    fclose(tf);
    if (getenv("EXPORT")) { FILE *ef = fopen(getenv("EXPORT"), "w"); seccomp_export_bpf(ctx, fileno(ef)); fclose(ef); }
    if (seccomp_load(ctx)) die("seccomp_load");
    filters = 1;
  } else if (!strcmp(mode, "notif") || !strcmp(mode, "notif_same") || !strcmp(mode, "notif_sync")) {
    sup_cpu = strcmp(mode, "notif") ? 1 : 3;
    struct sock_filter nf[] = {BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)), BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, SYS_getpid, 0, 1), BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_USER_NOTIF), BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW)};
    notif_fd = install(nf, 4, SECCOMP_FILTER_FLAG_NEW_LISTENER);
    if (notif_fd < 0) die("listener");
    if (!strcmp(mode, "notif_sync") && ioctl(notif_fd, SECCOMP_IOCTL_NOTIF_SET_FLAGS, SECCOMP_USER_NOTIF_FD_SYNC_WAKE_UP, 0)) die("set_flags");
    pthread_t t; pthread_create(&t, NULL, supervisor, NULL);
    insns = 4; filters = 1;
  } else if (!strcmp(mode, "ptrace")) {
    pid_t c = fork();
    if (c == 0) { pin(1); ptrace(PTRACE_TRACEME, 0, 0, 0); raise(SIGSTOP); double t0 = now(); loop_getpid(iter); double t1 = now();
      fprintf(stderr, "%f\n", (t1 - t0) / iter); _exit(0); }
    pin(3);
    int st; waitpid(c, &st, 0);
    ptrace(PTRACE_SETOPTIONS, c, 0, PTRACE_O_TRACESYSGOOD | PTRACE_O_EXITKILL);
    double t0 = now(); long stops = 0;
    for (;;) { ptrace(PTRACE_SYSCALL, c, 0, 0); if (waitpid(c, &st, 0) < 0 || WIFEXITED(st)) break; stops++; }
    double t1 = now();
    printf("{\"mode\":\"ptrace\",\"param\":0,\"iter\":%ld,\"ns_per_call\":%.2f,\"stops\":%ld}\n", iter, (t1 - t0) / iter, stops);
    return 0;
  } else if (strcmp(mode, "none") && strcmp(mode, "none_arg")) { fprintf(stderr, "mode?\n"); return 2; }

  long sink = 0;
  int arg = !strcmp(mode, "docker_arg") || !strcmp(mode, "none_arg");
  // warm up
  if (arg) for (int i = 0; i < 10000; i++) sink += personality(0xffffffff); else sink += loop_getpid(10000);
  double t0 = now();
  if (arg) for (long i = 0; i < iter; i++) sink += personality(0xffffffff); else sink += loop_getpid(iter);
  double t1 = now();
  printf("{\"mode\":\"%s\",\"param\":%ld,\"iter\":%ld,\"ns_per_call\":%.2f,\"filters\":%d,\"insns\":%d,\"executed\":%d,\"sink\":%ld}\n",
         mode, param, iter, (t1 - t0) / iter, filters, insns, executed, sink & 1);
  return 0;
}
