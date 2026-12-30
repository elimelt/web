// Confines itself to the files it already has open, then
// tries to open one more. gcc confine.c && ./a.out
#include <errno.h>
#include <fcntl.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <stdio.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>

#define LOAD(field) BPF_STMT(BPF_LD | BPF_W | BPF_ABS, \
  offsetof(struct seccomp_data, field))
#define IF(value, yes, no) \
  BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, value, yes, no)
#define RET(answer) BPF_STMT(BPF_RET | BPF_K, answer)

// The two numbers after a value: how many instructions to
// skip if it matches, and how many if it doesn't.
struct sock_filter filter[] = {
  LOAD(arch),
  IF(AUDIT_ARCH_X86_64, 0, 5),
  LOAD(nr),
  IF(SYS_read, 4, 0),
  IF(SYS_write, 3, 0),
  IF(SYS_fstat, 2, 0),
  IF(SYS_exit_group, 1, 0),
  RET(SECCOMP_RET_ERRNO | EPERM),
  RET(SECCOMP_RET_ALLOW),
};

int main(void) {
  struct sock_fprog prog = {
    sizeof filter / sizeof *filter, filter};
  prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
  if (syscall(SYS_seccomp, SECCOMP_SET_MODE_FILTER, 0, &prog))
    return perror("seccomp"), 1;
  int fd = open("/etc/hostname", O_RDONLY);
  perror(fd < 0 ? "open" : "opened");
}
