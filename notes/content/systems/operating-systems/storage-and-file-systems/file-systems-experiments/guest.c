// PID 1 of the guest that is recorded: saves /m/d/config once, the way the kernel command line says,
// and writes a mark to the end of the same disk before and after each call, so that the log of the
// disk also shows what the program was doing.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
#include <stdio.h>

static char cmd[4096];
static int raw, dir, sync_file, sync_dir, other;

static void mark(const char *what)
{
  char b[4096] __attribute__((aligned(4096))) = "MARK ";
  strcat(b, what);
  if (pwrite(raw, b, 4096, 63 << 20) != 4096) perror("mark");
}
static int t_openat(int d, const char *p, int fl, int mode)
{
  int fd = openat(d, p, fl, mode);
  mark("open");
  if (other) {                  // meanwhile another process saves a file of its own
    mark("other fsync");
    if (!fork()) {
      int o = open("/m/d/other", O_WRONLY);
      _exit(write(o, "x", 1) != 1 || fsync(o) < 0);
    }
    wait(0);
    mark("other fsync returns");
  }
  return fd;
}
static ssize_t t_write(int fd, const void *b, size_t n)
{
  ssize_t k = write(fd, b, n);
  mark("write");
  return k;
}
static int t_fsync(int fd)       // one that the run leaves out returns 0 and does nothing
{
  int is_dir = fd == dir, r;
  if (is_dir ? !sync_dir : !sync_file) return 0;
  mark(is_dir ? "fsync dir" : "fsync file");
  r = fsync(fd);
  mark(is_dir ? "fsync dir returns" : "fsync file returns");
  return r;
}
static int t_close(int fd)
{
  int r = close(fd);
  mark("close");
  return r;
}
static int t_renameat(int a, const char *p, int b, const char *q)
{
  int r = renameat(a, p, b, q);
  mark("rename");
  return r;
}

#define openat t_openat
#define write t_write
#define fsync t_fsync
#define close t_close
#define renameat t_renameat
#include "save.c"

// The two careless ways: empty the file and write it again, or write over its bytes.
static int rewrite(int flags, const char *text, size_t n)
{
  int fd = openat(dir, "config", O_WRONLY | flags, 0644);
  if (fd < 0 || write(fd, text, n) != (ssize_t)n || fsync(fd) < 0) return -1;
  return close(fd);
}
#undef openat
#undef write
#undef fsync
#undef close

static const char *arg(const char *k)
{
  static char v[8][64];
  static int n;
  char *p = strstr(cmd, k), *o = v[n++ % 8];
  int i = 0;
  if (p) for (p += strlen(k); *p > ' ' && i < 63;) o[i++] = *p++;
  o[i] = 0;
  return o;
}

int main(void)
{
  static char text[1 << 16];
  int f, r = -1, n;
  mkdir("/proc", 0755), mkdir("/dev", 0755), mkdir("/m", 0755);
  mount("proc", "/proc", "proc", 0, 0);
  mount("dev", "/dev", "devtmpfs", 0, 0);
  f = open("/dev/console", O_RDWR), dup2(f, 1), dup2(f, 2);
  setvbuf(stdout, 0, _IONBF, 0);
  f = open("/proc/cmdline", O_RDONLY);
  if (read(f, cmd, sizeof cmd - 1) < 0) perror("cmdline");
  raw = open("/dev/vda", O_RDWR | O_DIRECT);
  if (raw < 0 || mount("/dev/vda", "/m", "ext4", 0, arg("opts=")) < 0) perror("FAIL mount");
  dir = open("/m/d", O_RDONLY);
  sync_file = !!strchr(arg("sync="), 'f'), sync_dir = !!strchr(arg("sync="), 'd'), other = !!strchr(arg("sync="), 'x');
  n = atoi(arg("bytes="));
  memset(text, 'N', n);
  mark("start");
  const char *how = arg("how=");
  if (!strcmp(how, "rename")) r = save(dir, "config", "config.tmp", text, n);
  if (!strcmp(how, "truncate")) r = rewrite(O_TRUNC, text, n);
  if (!strcmp(how, "overwrite")) r = rewrite(0, text, n);
  if (!strcmp(how, "append")) r = rewrite(O_APPEND, text, n);
  if (strchr(arg("sync="), 's')) mark("sync"), sync(), mark("sync returns");
  if (r < 0) perror("FAIL save");
  mark("saved");
  sleep(atoi(arg("wait=")));
  mark("end");
  printf("DONE\n");
  reboot(RB_POWER_OFF);
}
