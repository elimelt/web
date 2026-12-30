// names.c: fills the kernel's cache of file names the way a busy machine does, then has the
// kernel drop names a few at a time and prints where the rest are. Runs in the lab guest.
//   names DIR FILES HOT OPEN SCAN STEPS FLUSH SEED: look at every file once in random order, at
//   about HOT of them again and again, keep about OPEN of them open. Then STEPS times: have the kernel
//   look at SCAN names, oldest first, and drop those not used lately. FLUSH 1 also empties
//   the allocator's arrays after each step, so that only names can keep a page.
#include <dirent.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static char *dir;
static unsigned seed = 11;
static unsigned rnd(unsigned n) { return (seed = seed * 1103515245u + 12345u) / 65536u % n; }

static void path(char *out, int i) { sprintf(out, "%s/d%02d/f%04d", dir, i % 40, i); }

static void look(int i) {
  char p[256];
  struct stat s;
  path(p, i);
  if (stat(p, &s)) { perror(p); exit(1); }
}

static void put(const char *file, const char *text) {
  int fd = open(file, O_WRONLY);
  if (fd < 0 || write(fd, text, strlen(text)) < 0) { perror(file); exit(1); }
  close(fd);
}

static void map(int step) {
  static char buf[1 << 20];
  put("/proc/slab_lab", "map dentry");
  int fd = open("/proc/slab_lab", O_RDONLY), n;
  printf("## step %d\n", step);
  fflush(stdout);
  while ((n = read(fd, buf, sizeof buf)) > 0)
    if (write(1, buf, n) < 0) exit(1);
  close(fd);
}

int main(int argc, char **argv) {
  if (argc < 9) return 2;
  dir = argv[1];
  int files = atoi(argv[2]), hot = atoi(argv[3]), keep = atoi(argv[4]), step = atoi(argv[5]), steps = atoi(argv[6]), flush = atoi(argv[7]);
  seed = atoi(argv[8]);
  int *order = malloc(files * sizeof *order);
  char scan[300], cmd[64], p[256];
  for (int i = 0; i < files; i++) order[i] = i;
  for (int i = files - 1; i > 0; i--) {
    int j = rnd(i + 1), t = order[i];
    order[i] = order[j], order[j] = t;
  }
  put("/sys/kernel/slab/dentry/shrink", "1");
  map(-1);
  // which names stay in use is left to chance: one lookup in files / hot, one in files / keep
  int *warm = malloc(files * sizeof *warm), n = 0, open_now = 0;
  for (int i = 0; i < files; i++) {
    look(order[i]);
    if (rnd(files / hot) == 0) warm[n++] = order[i];
    if (rnd(files / keep) == 0) {
      path(p, order[i]);
      if (open(p, O_RDONLY) < 0) { perror(p); return 1; }
      open_now++;
    }
  }
  printf("in use again and again: %d, open: %d\n", n, open_now);
  // the shrinker of this filesystem's names
  DIR *d = opendir("/sys/kernel/debug/shrinker");
  *scan = 0;
  for (struct dirent *e; d && (e = readdir(d));)
    if (strstr(e->d_name, "sb-ext4")) sprintf(scan, "/sys/kernel/debug/shrinker/%s/scan", e->d_name);
  if (!*scan) { puts("no shrinker"); return 1; }
  if (flush) put("/sys/kernel/slab/dentry/shrink", "1");
  map(0);
  sprintf(cmd, "0 0 %d", step);
  for (int s = 1; s <= steps; s++) {
    for (int i = 0; i < n; i++) look(warm[i]);
    put(scan, cmd);
    usleep(300000);  // the memory is freed after a grace period
    if (flush) put("/sys/kernel/slab/dentry/shrink", "1");
    map(s);
  }
  return 0;
}
