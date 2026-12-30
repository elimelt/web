#include "walk.h"
#include <sys/wait.h>

_Alignas(4096) static int x[1024];  // a page to itself

static void show(const char *who) {
  int now = x[0];
  printf("%-10s x=%d  %#018lx  at %p\n",
         who, now, entry(x), (void *)x);
  fflush(stdout);
}

int main(void) {
  x[0] = 1;
  show("before");
  if (fork() == 0) {
    show("child");
    x[0] = 2;
    show("child");
    return 0;
  }
  wait(NULL);
  show("parent");
  x[0] = 3;
  show("parent");
}
