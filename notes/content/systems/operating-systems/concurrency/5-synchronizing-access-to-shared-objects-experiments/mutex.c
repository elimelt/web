#include <linux/futex.h>
#include <stdatomic.h>
#include <sys/syscall.h>
#include <unistd.h>

// Sleeps, but only if *w is still v when the kernel looks.
static void futex_wait(atomic_int *w, int v) {
  syscall(SYS_futex, w, FUTEX_WAIT_PRIVATE, v, 0, 0, 0);
}
static void futex_wake_one(atomic_int *w) {
  syscall(SYS_futex, w, FUTEX_WAKE_PRIVATE, 1, 0, 0, 0);
}

// 0: free
// 1: held
// 2: held, and somebody may be asleep
void lock(atomic_int *w) {
  int free = 0;
  if (atomic_compare_exchange_strong(w, &free, 1))
    return;
  while (atomic_exchange(w, 2) != 0)
    futex_wait(w, 2);
}

void unlock(atomic_int *w) {
  if (atomic_exchange(w, 0) == 2)
    futex_wake_one(w);
}
