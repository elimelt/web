// read_blocks DEVICE N: N reads of 4 KiB with O_DIRECT, one at a time, at scattered places.
// A byte written to port 0x80 before (200) and after (201) each read marks it in the trace that registers.py takes.
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/io.h>
#include <unistd.h>

int main(int argc, char **argv) {
  int fd = argc > 2 ? open(argv[1], O_RDONLY | O_DIRECT) : -1;
  void *buf;
  if (fd < 0 || posix_memalign(&buf, 4096, 4096) || ioperm(0x80, 1, 1)) {
    perror("read_blocks");
    return 1;
  }
  int n = atoi(argv[2]);
  for (int i = 1; i <= n; i++) {
    off_t at = 4096L * 977 * i % (60L << 20) & ~4095L;
    outb(200, 0x80);
    if (pread(fd, buf, 4096, at) != 4096) return 1;
    outb(201, 0x80);
  }
  return 0;
}
