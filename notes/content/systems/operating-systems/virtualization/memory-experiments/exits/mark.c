// mark N: executes cpuid leaf 0x4d41524b with subleaf N, so that the host's trace shows where a workload starts and ends.
// mark quit: writes port 0xf4, which ends the run.
#include <cpuid.h>
#include <stdlib.h>
#include <sys/io.h>
int main(int c, char **v) {
  if (v[1][0] == 'q') { iopl(3); outb(0, 0xf4); return 0; }
  unsigned a, b, x, d; __cpuid_count(0x4d41524b, atoi(v[1]), a, b, x, d); return 0;
}
