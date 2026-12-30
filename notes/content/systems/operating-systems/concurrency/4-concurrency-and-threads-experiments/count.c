#include <stdio.h>
#include "uthread.c"

void count(void *name) {
  for (int i = 1; ; i++) {
    printf("%s%d ", (char *)name, i);
    yield();
  }
}

int main(void) {
  spawn(count, "b");
  spawn(count, "a");
  for (int turn = 0; turn < 3; turn++) {
    printf("main ");
    yield();
  }
  puts("");
}
