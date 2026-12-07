#include <stdatomic.h>
int flag, data;
_Atomic int aflag;
void wait_plain(void) { while (!flag) { } }
void wait_barrier(void) { while (!flag) { __asm__ volatile("" ::: "memory"); } }
void wait_atomic(void) { while (!atomic_load_explicit(&aflag, memory_order_relaxed)) { } }
int reorder(int v) { data = v; int f = flag; data = v + 1; return f; }
