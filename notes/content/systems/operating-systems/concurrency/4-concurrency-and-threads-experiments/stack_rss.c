// Memory cost of idle threads: create N threads that block on a barrier and
// report the default stack and guard sizes and how VmSize and VmRSS change.
//
//   stack_rss <threads>
#define _GNU_SOURCE
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static pthread_barrier_t start, stop;

static long status_kb(const char *key) {
  FILE *f = fopen("/proc/self/status", "r");
  char line[256];
  long v = -1;
  while (fgets(line, sizeof line, f))
    if (!strncmp(line, key, strlen(key))) v = atol(line + strlen(key) + 1);
  fclose(f);
  return v;
}

static void *idle(void *arg) {
  (void)arg;
  pthread_barrier_wait(&start);
  pthread_barrier_wait(&stop);
  return NULL;
}

int main(int argc, char **argv) {
  int n = argc > 1 ? atoi(argv[1]) : 1000;
  pthread_attr_t a;
  size_t stack, guard;
  pthread_getattr_default_np(&a);
  pthread_attr_getstacksize(&a, &stack);
  pthread_attr_getguardsize(&a, &guard);
  long size0 = status_kb("VmSize:"), rss0 = status_kb("VmRSS:");
  pthread_barrier_init(&start, NULL, n + 1);
  pthread_barrier_init(&stop, NULL, n + 1);
  pthread_t *t = malloc(sizeof *t * n);
  for (int i = 0; i < n; i++)
    if (pthread_create(&t[i], NULL, idle, NULL)) { perror("pthread_create"); return 1; }
  pthread_barrier_wait(&start);
  long size1 = status_kb("VmSize:"), rss1 = status_kb("VmRSS:");
  pthread_barrier_wait(&stop);
  for (int i = 0; i < n; i++) pthread_join(t[i], NULL);
  printf("{\"test\":\"stack_rss\",\"threads\":%d,\"default_stack_kib\":%zu,\"guard_kib\":%zu,"
         "\"vmsize_kib_per_thread\":%.1f,\"vmrss_kib_per_thread\":%.1f}\n",
         n, stack >> 10, guard >> 10, (double)(size1 - size0) / n, (double)(rss1 - rss0) / n);
  return 0;
}
