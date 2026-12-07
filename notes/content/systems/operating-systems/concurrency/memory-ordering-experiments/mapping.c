#include <stdatomic.h>
_Atomic int x, y;
int plain;
void store_seq_cst(int v) { atomic_store_explicit(&x, v, memory_order_seq_cst); }
void store_release(int v) { atomic_store_explicit(&x, v, memory_order_release); }
void store_relaxed(int v) { atomic_store_explicit(&x, v, memory_order_relaxed); }
int load_seq_cst(void) { return atomic_load_explicit(&y, memory_order_seq_cst); }
int load_acquire(void) { return atomic_load_explicit(&y, memory_order_acquire); }
int load_relaxed(void) { return atomic_load_explicit(&y, memory_order_relaxed); }
void fence_seq_cst(void) { atomic_thread_fence(memory_order_seq_cst); }
void fence_acq_rel(void) { atomic_thread_fence(memory_order_acq_rel); }
int exchange_acq_rel(int v) { return atomic_exchange_explicit(&x, v, memory_order_acq_rel); }
int fetch_add_relaxed(int v) { return atomic_fetch_add_explicit(&x, v, memory_order_relaxed); }
int sb_thread0(void) {
  atomic_store_explicit(&x, 1, memory_order_seq_cst);
  return atomic_load_explicit(&y, memory_order_seq_cst);
}
int sb_thread0_relacq(void) {
  atomic_store_explicit(&x, 1, memory_order_release);
  return atomic_load_explicit(&y, memory_order_acquire);
}
