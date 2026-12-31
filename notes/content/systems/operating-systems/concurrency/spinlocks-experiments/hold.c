// hold.c: how long a critical section takes while other threads wait for its
// lock, with the protected data in the lock's own cache line or in another.
//
// Every thread loops: acquire, follow 100 indices round a small table, add one
// to a counter, release. Each load needs the result of the one before. The
// holder reads the cycle counter at both ends of the critical section.
// The locks are those of ../lock_bench.c, and one with exponential back-off.
//
// Build: gcc -O2 -pthread -o hold hold.c
// Run:   ./hold <tas|backoff|ttas> <apart|together> <threads> <millis>
// Prints: lock,layout,threads,sections_per_sec,hold_ticks_median,min_share

#define main lock_bench_main
#include "../lock_bench.c"
#undef main
#include <sched.h>
#include <x86intrin.h>

#define STEPS 100
#define SAMPLES 200000

// The table is a cycle through 0 to 5. With the counter it fills 56 bytes.
struct table { volatile long next[6], count; };

// Together, the lock word is in the first 8 bytes of the table's line.
static union {
  tas_lock lock;
  struct { long space; struct table t; } line;
} both = {.line.t.next = {3, 5, 4, 1, 0, 2}};
static struct { _Alignas(CACHELINE) struct table t; } apart = {.t.next = {3, 5, 4, 1, 0, 2}};

// Test-and-set that waits longer after each failure: 1 to 1,024 pauses,
// drawn at random below a limit that doubles.
static void backoff_acquire(tas_lock *l) {
  static _Thread_local uint32_t r;
  if (!r) r = (uint32_t)(uintptr_t)&r | 1;
  uint32_t limit = 16;
  while (atomic_exchange_explicit(&l->held, 1, memory_order_acquire)) {
    r ^= r << 13; r ^= r >> 17; r ^= r << 5;
    for (uint32_t i = r % limit + 1; i; i--) cpu_relax();
    if (limit < 1024) limit *= 2;
  }
}

static void (*take)(tas_lock *);
static struct table *table;

typedef struct { _Alignas(CACHELINE) long id, sections; uint32_t *ticks; } job;

static void *loop(void *arg) {
  job *j = arg;
  cpu_set_t set; CPU_ZERO(&set); CPU_SET(j->id % 4, &set);
  sched_setaffinity(0, sizeof set, &set);
  while (!atomic_load(&go)) cpu_relax();
  long n = 0;
  while (!atomic_load_explicit(&stop, memory_order_relaxed)) {
    take(&both.lock);
    uint64_t t = __rdtsc();
    long at = 0;
    for (int i = 0; i < STEPS; i++) at = table->next[at];
    table->count += at < 6;
    unsigned aux;
    uint64_t d = __rdtscp(&aux) - t;
    tas_release(&both.lock);
    j->ticks[n++ % SAMPLES] = d > UINT32_MAX ? UINT32_MAX : (uint32_t)d;
  }
  j->sections = n;
  return NULL;
}

static int below(const void *a, const void *b) {
  uint32_t x = *(const uint32_t *)a, y = *(const uint32_t *)b;
  return (x > y) - (x < y);
}

int main(int argc, char **argv) {
  if (argc != 5) return fprintf(stderr, "see the top of hold.c\n"), 2;
  take = !strcmp(argv[1], "tas") ? tas_acquire : !strcmp(argv[1], "ttas") ? ttas_acquire : backoff_acquire;
  table = !strcmp(argv[2], "together") ? &both.line.t : &apart.t;
  int threads = atoi(argv[3]), millis = atoi(argv[4]);
  static job jobs[16];
  pthread_t tid[16];
  for (int i = 0; i < threads; i++) {
    jobs[i].id = i;
    jobs[i].ticks = calloc(SAMPLES, sizeof(uint32_t));
    pthread_create(&tid[i], NULL, loop, &jobs[i]);
  }
  atomic_store(&go, 1);
  usleep(millis * 1000);
  atomic_store(&stop, 1);
  long total = 0, least = -1;
  size_t k = 0;
  uint32_t *all = malloc(sizeof(uint32_t) * SAMPLES * threads);
  for (int i = 0; i < threads; i++) {
    pthread_join(tid[i], NULL);
    long n = jobs[i].sections;
    total += n;
    if (least < 0 || n < least) least = n;
    size_t kept = n < SAMPLES ? n : SAMPLES;
    memcpy(all + k, jobs[i].ticks, kept * sizeof *all);
    k += kept;
  }
  if (table->count != total) return fprintf(stderr, "mutual exclusion broken\n"), 1;
  qsort(all, k, sizeof *all, below);
  printf("%s,%s,%d,%.0f,%u,%.3f\n", argv[1], argv[2], threads, total * 1000.0 / millis, all[k / 2], (double)least * threads / total);
}
