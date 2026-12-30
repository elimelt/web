#include <stdint.h>
#include <stdalign.h>

struct slot { alignas(64) uint64_t n; };

void count_lines(const char *buf, long len,
                 struct slot *mine) {
  uint64_t n = 0;
  for (long i = 0; i < len; i++)
    n += buf[i] == '\n';
  mine->n = n;
}
