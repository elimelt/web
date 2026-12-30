// linecount.c: count the lines of a file, a piece at a time.
//   gcc -O2 -DPIECE=65536 -o linecount linecount.c && ./linecount FILE
// test_pieces.py compares it with wc -l for several values of PIECE.
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

#ifndef PIECE
#define PIECE 65536
#endif

int main(int argc, char **argv) {
  int fd = argc > 1 ? open(argv[1], O_RDONLY) : 0;
  static char buf[PIECE];
  long lines = 0;
  ssize_t n;
  while ((n = read(fd, buf, PIECE)) > 0)
    for (ssize_t i = 0; i < n; i++)
      lines += buf[i] == '\n';
  if (n < 0) { perror("read"); return 1; }
  printf("%ld\n", lines);
}
