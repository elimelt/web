// Sets up a process state and executes a target, so the kernel's execve
// capability rules can be observed.
//   launch RUID EUID INH PERM EFF BSET AMB FLAGS TARGET
// INH, PERM, EFF, BSET and AMB are hexadecimal capability masks; BSET is the
// bounding set to keep. FLAGS: n = set no_new_privs, r = set SECBIT_NOROOT.
// Prints a JSON line with the state before execve, then the target's output,
// or {"execve_errno":N} if execve fails.
#define _GNU_SOURCE
#include <errno.h>
#include <linux/capability.h>
#include <linux/securebits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <unistd.h>

static void setcaps(unsigned long long inh, unsigned long long perm, unsigned long long eff) {
  struct __user_cap_header_struct h = {_LINUX_CAPABILITY_VERSION_3, 0};
  struct __user_cap_data_struct d[2] = {{(unsigned)eff, (unsigned)perm, (unsigned)inh}, {(unsigned)(eff >> 32), (unsigned)(perm >> 32), (unsigned)(inh >> 32)}};
  if (syscall(SYS_capset, &h, d)) { perror("capset"); exit(3); }
}

int main(int argc, char **argv) {
  if (argc != 10) { fprintf(stderr, "usage\n"); return 2; }
  unsigned ruid = atoi(argv[1]), euid = atoi(argv[2]);
  unsigned long long inh = strtoull(argv[3], 0, 16), perm = strtoull(argv[4], 0, 16), eff = strtoull(argv[5], 0, 16),
                     bset = strtoull(argv[6], 0, 16), amb = strtoull(argv[7], 0, 16);
  const char *flags = argv[8];
  struct __user_cap_header_struct h0 = {_LINUX_CAPABILITY_VERSION_3, 0};
  struct __user_cap_data_struct d0[2];
  syscall(SYS_capget, &h0, d0);
  unsigned long long avail = d0[0].permitted | (unsigned long long)d0[1].permitted << 32;
  if ((inh | perm | eff | amb) & ~avail) { fprintf(stderr, "requested caps outside %llx\n", avail); return 3; }
  for (int c = 0; c <= 40; c++) if (!(bset >> c & 1)) if (prctl(PR_CAPBSET_DROP, c, 0, 0, 0)) { perror("bset"); return 3; }
  unsigned sb = SECBIT_KEEP_CAPS;
  if (strchr(flags, 'r')) sb |= SECBIT_NOROOT;
  if (prctl(PR_SET_SECUREBITS, sb, 0, 0, 0)) { perror("securebits"); return 3; }
  // keep full permitted while changing uids, then set the requested sets
  if (setresuid(ruid, euid, euid)) { perror("setresuid"); return 3; }
  // KEEP_CAPS keeps permitted but setresuid clears effective; restore it to allow capset
  setcaps(inh | (avail & bset), perm | avail, 0);
  setcaps(inh, perm, eff);
  for (int c = 0; c <= 40; c++) if (amb >> c & 1) if (prctl(PR_CAP_AMBIENT, PR_CAP_AMBIENT_RAISE, c, 0, 0)) { perror("ambient"); return 3; }
  if (strchr(flags, 'n') && prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0)) { perror("nnp"); return 3; }
  // clear KEEP_CAPS (execve does it anyway) but keep NOROOT
  prctl(PR_SET_SECUREBITS, sb & ~SECBIT_KEEP_CAPS, 0, 0, 0);
  fflush(stdout);
  execl(argv[9], argv[9], (char *)0);
  printf("{\"execve_errno\":%d}\n", errno);
  return 0;
}
