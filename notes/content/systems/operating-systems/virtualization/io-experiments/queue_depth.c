// queue_depth FILE SECONDS RUNS ROW [mark]: random 4 KiB O_DIRECT reads with 1 to 64 in flight, and the interrupts
// the disk raised for them, from the row of /proc/interrupts that contains ROW ("virtio1-req"). Whatever has
// finished is read again at once, in one submission. With "mark", port 0x80 tells registers.py which depth runs.
#define _GNU_SOURCE
#include <fcntl.h>
#include <linux/aio_abi.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/io.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>

static double now(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return t.tv_sec + t.tv_nsec * 1e-9;
}

static long interrupts(const char *row) {
  char line[4096];
  long sum = 0;
  FILE *f = fopen("/proc/interrupts", "r");
  while (f && fgets(line, sizeof line, f)) {
    if (!strstr(line, row)) continue;
    char *p = strchr(line, ':') + 1;
    for (long i = sysconf(_SC_NPROCESSORS_ONLN); i > 0; i--) sum += strtol(p, &p, 10);
  }
  if (f) fclose(f);
  return sum;
}

int main(int argc, char **argv) {
  if (argc < 5) return 2;
  int fd = open(argv[1], O_RDONLY | O_DIRECT), runs = atoi(argv[3]), mark = argc > 5 && !ioperm(0x80, 1, 1);
  if (fd < 0) {
    perror(argv[1]);
    return 1;
  }
  uint64_t blocks = lseek(fd, 0, SEEK_END) / 4096, x = 88172645463325252ull;
  double secs = atof(argv[2]);
  static struct iocb cb[64];
  char *buf;
  if (posix_memalign((void **)&buf, 4096, 64 * 4096)) return 1;
  for (int run = 1; run <= runs; run++)
    for (int depth = 1; depth <= 64; depth *= 2) {
      aio_context_t ctx = 0;
      struct iocb *batch[64];
      struct io_event done[64];
      if (syscall(SYS_io_setup, 128, &ctx)) return 1;
      if (mark) outb(10 + depth, 0x80);
      long before = interrupts(argv[4]), reads = 0;
      double t0 = now();
      int flying = 0, next = depth;
      for (int i = 0; i < depth; i++) batch[i] = &cb[i];
      while (next || flying) {
        for (int j = 0; j < next; j++) {
          x ^= x << 13, x ^= x >> 7, x ^= x << 17;
          uint64_t slot = batch[j] - cb;
          *batch[j] = (struct iocb){.aio_fildes = fd, .aio_lio_opcode = IOCB_CMD_PREAD, .aio_data = slot,
            .aio_buf = (uintptr_t)(buf + slot * 4096), .aio_nbytes = 4096, .aio_offset = x % blocks * 4096};
        }
        if (next && syscall(SYS_io_submit, ctx, next, batch) != next) return 1;
        flying += next;
        int got = syscall(SYS_io_getevents, ctx, 1L, 64L, done, NULL);
        if (got < 0) return 1;
        flying -= got, reads += got;
        next = now() - t0 < secs ? got : 0;
        for (int j = 0; j < next; j++) batch[j] = &cb[done[j].data];
      }
      double t = now() - t0;
      long raised = interrupts(argv[4]) - before;
      if (mark) outb(110 + depth, 0x80);
      printf("{\"run\": %d, \"depth\": %d, \"reads\": %ld, \"per_second\": %.0f, \"interrupts\": %ld, \"per_read\": %.4f}\n",
             run, depth, reads, reads / t, raised, (double)raised / reads);
      fflush(stdout);
      syscall(SYS_io_destroy, ctx);
    }
  return 0;
}
