// first_pause FILE MB [HOG_MB]: writes MB megabytes, one per call, marking each in the kernel's trace, and reports how much
// was written when the kernel first made it pause (trace event balance_dirty_pages). HOG_MB of other memory is held meanwhile.
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#define TR "/sys/kernel/tracing/"
static void put(const char *path, const char *s) { int fd = open(path, O_WRONLY | O_TRUNC); if (fd < 0 || write(fd, s, strlen(s)) < 0) perror(path); close(fd); }
static long num(const char *l, const char *key) { char *p = strstr(l, key); return p ? atol(p + strlen(key)) : -1; }
int main(int argc, char **argv) {
  long mb = atol(argv[2]), hog = argc > 3 ? atol(argv[3]) << 20 : 0;
  char *h = malloc(hog + 1), *b = malloc(1 << 20), m[32], line[1024];
  memset(h, 1, hog); memset(b, 'x', 1 << 20);
  put(TR "trace", ""); put(TR "events/writeback/balance_dirty_pages/enable", "1");
  int mk = open(TR "trace_marker", O_WRONLY), fd = open(argv[1], O_WRONLY | O_CREAT | O_TRUNC, 0600);
  for (long i = 0; i < mb; i++) {
    if (write(fd, b, 1 << 20) != 1 << 20) perror("write");
    if (write(mk, m, sprintf(m, "MB %ld", i + 1)) < 0) perror("marker");
  }
  put(TR "events/writeback/balance_dirty_pages/enable", "0");
  long at = 0, pauses = 0, first = -1; char keep[1024] = "";
  FILE *t = fopen(TR "trace", "r");
  while (fgets(line, sizeof line, t)) {
    char *p = strstr(line, "MB ");
    if (strstr(line, "balance_dirty_pages:")) { if (num(line, " pause=") > 0) { pauses++; if (first < 0) { first = at; strcpy(keep, strstr(line, "balance_dirty")); } } }
    else if (p) at = atol(p + 3);
  }
  printf("RESULT first pause after %ld MB, %ld pauses | %s", first, pauses, *keep ? keep : "\n");
  put(TR "trace", ""); unlink(argv[1]); sync();
}
