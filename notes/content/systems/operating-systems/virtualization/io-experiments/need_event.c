// Linux's test for "does the other side want a signal now?", and a check of it against counting, for every index near
// the wrap and every batch of up to 64 entries.
//   cc need_event.c && ./a.out
#include <stdint.h>
#include <stdio.h>
typedef uint16_t u16;

int need_event(u16 event, u16 new, u16 old) {
  return (u16)(new - event - 1) < (u16)(new - old);
}

int main(void) {
  long tried = 0;
  for (int o = 65436; o < 65636; o++)
    for (int n = 0; n <= 64; n++)
      for (int e = 65336; e < 65836; e++) {
        int among = 0;
        for (int i = 0; i < n; i++) among |= (u16)(o + i) == (u16)e;
        if (need_event(e, o + n, o) != among) return printf("wrong at %d %d %d\n", e, o + n, o), 1;
        tried++;
      }
  printf("%ld cases agree\n", tried);
  printf("%d %d %d\n", need_event(41, 44, 41), need_event(41, 45, 44), need_event(65535, 2, 65534));
  return 0;
}
