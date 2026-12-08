// Busy loop for <seconds>, used at SCHED_IDLE priority to keep a CPU from
// entering the idle loop (and executing HLT) without competing with the test.
//
//   chrt --idle 0 taskset -c <cpu> spin <seconds>
#include <stdlib.h>
#include <time.h>
int main(int argc, char **argv) {
  time_t end = time(NULL) + (argc > 1 ? atoi(argv[1]) : 10);
  volatile unsigned long x = 0;
  while (time(NULL) < end) for (int i = 0; i < 1000000; i++) x++;
  return 0;
}
