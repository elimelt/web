// Prints one line of addresses for the regions ASLR places independently or
// not: the executable's text, the brk heap, the main thread's stack, an
// anonymous mmap, the C library, the vDSO, and a 64 MiB malloc (served by mmap).
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/auxv.h>
#include <sys/mman.h>
#include <unistd.h>

int main(int argc, char **argv) {
  (void)argc;
  int local;
  void *brk0 = sbrk(0);
  void *anon = mmap(NULL, 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  void *big = malloc(64 << 20);
  void *libc = dlsym(RTLD_DEFAULT, "printf");
  printf("%lx %lx %lx %lx %lx %lx %lx %lx\n", (uintptr_t)&main, (uintptr_t)brk0, (uintptr_t)&local, (uintptr_t)argv,
         (uintptr_t)anon, (uintptr_t)libc, (uintptr_t)getauxval(AT_SYSINFO_EHDR), (uintptr_t)big);
  return 0;
}
