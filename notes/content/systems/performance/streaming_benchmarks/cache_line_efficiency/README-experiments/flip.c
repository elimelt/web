// Which bytes of a buffer can change what a loop returns?
//   cc -O3 -std=c11 -Wall -o flip flip.c && ./flip
// seq8 and seq64 have the loop bodies of ../benchmark.c.
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define CACHE_LINE 64
typedef uint64_t loop(uint8_t *buf, size_t n);

uint64_t seq8(uint8_t *buf, size_t n)
{
  volatile uint64_t s = 0;
  for (size_t i = 0; i < n; i += CACHE_LINE)
    s += *(uint64_t *)(buf + i);
  return s;
}

uint64_t seq64(uint8_t *buf, size_t n)
{
  volatile uint64_t s = 0;
  for (size_t i = 0; i < n; i += CACHE_LINE)
  {
    __attribute__((aligned(16))) uint8_t tmp[CACHE_LINE];
    memcpy(tmp, buf + i, CACHE_LINE);
    s += tmp[0];
  }
  return s;
}

uint64_t repaired(uint8_t *buf, size_t n)
{
  volatile uint64_t s = 0;
  for (size_t i = 0; i < n; i += CACHE_LINE)
  {
    uint64_t word[8], sum = 0;
    memcpy(word, buf + i, CACHE_LINE);
    for (int k = 0; k < 8; k++)
      sum += word[k];
    s += sum;
  }
  return s;
}

int matters(loop *f, uint8_t *buf, size_t n, size_t byte)
{
  uint64_t before = f(buf, n);
  buf[byte] ^= 1;
  uint64_t after = f(buf, n);
  buf[byte] ^= 1;
  return before != after;
}

int main(void)
{
  _Alignas(64) uint8_t buf[4096];
  for (size_t i = 0; i < sizeof buf; i++)
    buf[i] = (uint8_t)(i * 167 + 13);

  struct { const char *name; loop *f; } all[] = {
    {"seq8", seq8}, {"seq64", seq64}, {"repaired", repaired}};
  for (int k = 0; k < 3; k++)
  {
    // One character per byte of a line, checked on all 64 lines.
    char row[CACHE_LINE + 1] = {0};
    for (size_t b = 0; b < sizeof buf; b++)
    {
      char c = matters(all[k].f, buf, sizeof buf, b) ? '#' : '.';
      if (b >= CACHE_LINE && row[b % CACHE_LINE] != c)
        return puts("lines differ"), 1;
      row[b % CACHE_LINE] = c;
    }
    int count = 0;
    for (int b = 0; b < CACHE_LINE; b++)
      count += row[b] == '#';
    printf("%s: %d of 64\n%.32s\n%.32s\n", all[k].name, count, row, row + 32);
  }
}
