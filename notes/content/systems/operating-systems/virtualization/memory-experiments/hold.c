// Runs inside the guest: writes a string into each of three pages, prints where
// they are, and spins so that this process's page tables stay loaded.
#define _GNU_SOURCE
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>

int main(void) {
  char *p = mmap(0, 8192, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  char on_stack[] = "found: a string on the stack";
  strcpy(p, "found: the guest's data page");
  strcpy(p + 4096, "found: the page after it");
  printf("HOLD %p %p %p\n", (void *)p, (void *)(p + 4096), (void *)on_stack);
  fflush(stdout);
  for (volatile long i = 0;; i++) ;
}
