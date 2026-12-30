// edits.c: which edits of a page table entry interrupt another CPU?
// The main thread, on CPU 2, makes one kind of edit to page after page. A
// second thread of the process spins on CPU 3. The "TLB" row of
// /proc/interrupts counts the flush handler running on CPU 3; the thread's
// context switches show whether it was on its CPU the whole time.
//
// Build: gcc -O2 -pthread -o edits edits.c     Run: ./edits RUN FILE
// FILE is created on a disk file system (not tmpfs) for the shared mapping.
#define _GNU_SOURCE
#include <fcntl.h>
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

enum { N = 4096, SYNCED = 512 };
#define PAGE 4096L
static volatile int stop;
static int run;

static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  if (sched_setaffinity(0, sizeof s, &s)) perror("affinity"), exit(1);
}
static void *spin(void *arg) {
  (void)arg;
  pin(3);
  while (!stop) __asm__ volatile("pause");
  return 0;
}
static long interrupts(void) {  // on CPU 3
  FILE *f = fopen("/proc/interrupts", "r");
  char line[4096];
  long v = -1;
  while (fgets(line, sizeof line, f))
    if (sscanf(line, " TLB: %*d %*d %*d %ld", &v) == 1) break;
  fclose(f);
  return v;
}
static long faults(void) {
  struct rusage r;
  getrusage(RUSAGE_SELF, &r);
  return r.ru_minflt;
}

#define EDIT(name, n, body)                                                                      \
  do {                                                                                           \
    long f0 = faults(), i0 = interrupts();                                                       \
    for (long i = 0; i < (n); i++) { body; }                                                     \
    long i1 = interrupts(), f1 = faults();                                                       \
    printf("{\"run\":%d,\"edit\":\"%s\",\"edits\":%d,\"interrupts\":%ld,\"faults\":%ld}\n", run, \
           name, (int)(n), i1 - i0, f1 - f0);                                                    \
  } while (0)
#define P(i) (m + (i) * PAGE)

int main(int argc, char **argv) {
  if (argc < 3) return 2;
  run = atoi(argv[1]);
  pin(2);
  pthread_t t;
  pthread_create(&t, 0, spin, 0);
  usleep(100000);
  volatile char sink = 0;
  char *m = mmap(0, N * PAGE, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  madvise(m, N * PAGE, MADV_NOHUGEPAGE);

  EDIT("nothing", N, sink += i);
  EDIT("empty to shared zero page, by a read", N, sink += *P(i));
  EDIT("shared zero page to own frame, by a write", N, *P(i) = 1);
  EDIT("writable to read-only, mprotect", N, mprotect(P(i), PAGE, PROT_READ));
  EDIT("read-only to writable, mprotect", N, mprotect(P(i), PAGE, PROT_READ | PROT_WRITE));
  EDIT("writable to no access, mprotect", N, mprotect(P(i), PAGE, PROT_NONE));
  EDIT("no access to writable, mprotect", N, mprotect(P(i), PAGE, PROT_READ | PROT_WRITE));
  for (long i = 0; i < N; i++) *P(i) = 2;
  pid_t c = fork();  // makes every page read-only in both; the child leaves
  if (!c) _exit(0);
  waitpid(c, 0, 0);
  EDIT("read-only to writable, by a write, sole owner", N, *P(i) = 3);
  int go[2];
  if (pipe(go)) return 1;
  c = fork();  // this child stays, so the frames are shared
  if (!c) {
    char b;
    _exit(read(go[0], &b, 1) != 1);
  }
  EDIT("shared frame to own copy, by a write", N, *P(i) = 4);
  if (write(go[1], "x", 1) != 1) return 1;
  waitpid(c, 0, 0);
  EDIT("present to empty, MADV_DONTNEED", N, madvise(P(i), PAGE, MADV_DONTNEED));
  EDIT("empty to own frame, by a write", N, *P(i) = 1);
  EDIT("present to empty, munmap", N, munmap(P(i), PAGE));

  // A page of a file, written and then written back: its dirty bit is cleared.
  int fd = open(argv[2], O_RDWR | O_CREAT | O_TRUNC, 0600);
  if (fd < 0 || ftruncate(fd, SYNCED * PAGE)) return perror(argv[2]), 1;
  char *s = mmap(0, SYNCED * PAGE, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
  for (long i = 0; i < SYNCED; i++) s[i * PAGE] = 1;
  EDIT("dirty to clean, msync", SYNCED, msync(s + i * PAGE, PAGE, MS_SYNC));
  unlink(argv[2]);
  stop = 1;
  pthread_join(t, 0);
  return 0;
}
