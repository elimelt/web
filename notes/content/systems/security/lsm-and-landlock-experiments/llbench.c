// open(2)+close(2) latency under Landlock, by path depth, number of layers
// and where the granting rule sits.
//   llbench DEPTH LAYERS (root|leaf) ITER
// The file is /tmp/llb/d1/d2/.../dDEPTH/f. With "root" every layer's rule is
// on "/", so the walk climbs to the root; with "leaf" the rule is on dDEPTH,
// so the walk stops at the file's parent.
#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/landlock.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e9 + t.tv_nsec; }
int main(int argc, char **argv) {
  int depth = atoi(argv[1]), layers = atoi(argv[2]); const char *pos = argv[3]; long iter = atol(argv[4]);
  cpu_set_t s; CPU_ZERO(&s); CPU_SET(1, &s); sched_setaffinity(0, sizeof s, &s);
  char path[4096] = "/tmp/llb";
  mkdir(path, 0755);
  for (int i = 1; i <= depth; i++) { char c[16]; snprintf(c, sizeof c, "/d%d", i); strcat(path, c); mkdir(path, 0755); }
  char dir[4096]; strcpy(dir, path);
  strcat(path, "/f");
  close(open(path, O_CREAT | O_WRONLY, 0644));
  prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
  for (int l = 0; l < layers; l++) {
    struct landlock_ruleset_attr a = {.handled_access_fs = LANDLOCK_ACCESS_FS_READ_FILE | LANDLOCK_ACCESS_FS_WRITE_FILE};
    int rfd = syscall(SYS_landlock_create_ruleset, &a, sizeof a, 0);
    int pfd = open(!strcmp(pos, "root") ? "/" : dir, O_PATH);
    struct landlock_path_beneath_attr pb = {.allowed_access = LANDLOCK_ACCESS_FS_READ_FILE, .parent_fd = pfd};
    if (syscall(SYS_landlock_add_rule, rfd, LANDLOCK_RULE_PATH_BENEATH, &pb, 0)) { perror("add_rule"); return 1; }
    if (syscall(SYS_landlock_restrict_self, rfd, 0)) { perror("restrict"); return 1; }
    close(pfd); close(rfd);
  }
  for (int i = 0; i < 20000; i++) close(open(path, O_RDONLY));
  double t0 = now();
  for (long i = 0; i < iter; i++) { int fd = open(path, O_RDONLY); if (fd < 0) { perror("open"); return 1; } close(fd); }
  double t1 = now();
  printf("{\"depth\":%d,\"layers\":%d,\"rule\":\"%s\",\"iter\":%ld,\"ns_per_open\":%.1f}\n", depth, layers, pos, iter, (t1 - t0) / iter);
  return 0;
}
