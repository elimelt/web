// A driver that posts requests and a device that goes to sleep when it runs
// out, on two CPUs. Counts the times a request is left in the queue while
// the device sleeps.
//   cc -O2 -pthread sleep_race.c && ./a.out REQUESTS [NUMBER OF THIS RUN]
#define _GNU_SOURCE
#include <poll.h>
#include <pthread.h>
#include <sched.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/eventfd.h>
#include <unistd.h>

#define load(x) atomic_load_explicit(&(x), memory_order_acquire)
#define store(x, v) atomic_store_explicit(&(x), v, memory_order_release)
#define smp_mb() atomic_thread_fence(memory_order_seq_cst)

static _Alignas(64) atomic_uint avail_idx;  // requests posted so far
static _Alignas(64) atomic_bool wake_me;    // the device wants a kick
static _Alignas(64) atomic_uint taken;      // requests the device has taken
static _Alignas(64) atomic_uint through;    // posts that have returned
static _Alignas(64) atomic_bool stop;
static bool look_again, device_mb, driver_mb;
static int bell;
static long kicks, stranded;

static void kick(void) {
  uint64_t one = 1;
  if (write(bell, &one, 8) == 8) kicks++;
}

// A device would sleep until the next kick. This one looks after 5 ms: if
// a request is there, its post has returned and no kick came, it's stranded.
static void sleep_until_kicked(unsigned last) {
  struct pollfd p = {.fd = bell, .events = POLLIN};
  uint64_t n;
  unsigned i;
  if (poll(&p, 1, 5) == 0 && (i = load(avail_idx)) != last) {
    while (load(through) < i);
    if (poll(&p, 1, 0) == 0) stranded++;
  }
  if (read(bell, &n, 8) < 0) n = 0;
}

// The printed pair. The device has taken `last` requests and sees no more.
static void wait_for_work(unsigned last) {
  store(wake_me, true);
  smp_mb();
  if (load(avail_idx) == last)
    sleep_until_kicked(last);
  store(wake_me, false);
}

static void post(unsigned n) {
  store(avail_idx, n);
  smp_mb();
  if (load(wake_me))
    kick();
}

// The same two with parts missing.
static void wait_without(unsigned last) {
  store(wake_me, true);
  if (device_mb) smp_mb();
  if (!look_again || load(avail_idx) == last) sleep_until_kicked(last);
  store(wake_me, false);
}

static void post_without(unsigned n) {
  store(avail_idx, n);
  if (driver_mb) smp_mb();
  if (load(wake_me)) kick();
}

static void pin(int cpu) {
  cpu_set_t s;
  CPU_ZERO(&s);
  CPU_SET(cpu, &s);
  pthread_setaffinity_np(pthread_self(), sizeof s, &s);
}

// Requests come in pairs: the first once the device has nothing left, the
// second at a random moment after it, so that some land in the gap.
static void *driver(void *arg) {
  unsigned n = *(unsigned *)arg, x = 2463534242u;
  bool whole = look_again && device_mb && driver_mb;
  pin(1);
  for (unsigned i = 1; i <= n; i++) {
    if (i & 1) while (load(taken) != i - 1);
    x ^= x << 13, x ^= x >> 17, x ^= x << 5;
    for (volatile unsigned k = 0; k < x % 4000; k++);
    if (whole) post(i); else post_without(i);
    store(through, i);
  }
  while (load(taken) != n);
  store(stop, true);
  kick();
  return NULL;
}

int main(int argc, char **argv) {
  unsigned n = argc > 1 ? atoi(argv[1]) : 1000000;
  static const bool sets[][3] = {{0, 1, 1}, {1, 1, 1}, {1, 0, 1}, {1, 1, 0}, {1, 0, 0}};
  int run = argc > 2 ? atoi(argv[2]) : 1;
  pin(2);
  for (unsigned s = 0; s < sizeof sets / sizeof *sets; s++) {
    look_again = sets[s][0], device_mb = sets[s][1], driver_mb = sets[s][2];
    store(avail_idx, 0);
    store(taken, 0);
    store(through, 0);
    store(stop, false);
    store(wake_me, false);
    kicks = stranded = 0;
    bell = eventfd(0, EFD_NONBLOCK);
    bool whole = look_again && device_mb && driver_mb;
    pthread_t t;
    pthread_create(&t, NULL, driver, &n);
    for (unsigned last = 0; !load(stop);) {
      unsigned i = load(avail_idx);
      if (i != last) store(taken, last = i);
      else if (whole) wait_for_work(last);
      else wait_without(last);
    }
    pthread_join(t, NULL);
    close(bell);
    printf("{\"run\": %d, \"look_again\": %s, \"device_barrier\": %s, \"driver_barrier\": %s, \"requests\": %u, \"kicks\": %ld, \"stranded\": %ld}\n",
           run, look_again ? "true" : "false", device_mb ? "true" : "false", driver_mb ? "true" : "false", n, kicks, stranded);
    fflush(stdout);
  }
  return 0;
}
