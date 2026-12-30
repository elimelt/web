// A thread library for x86-64: threads take turns in one kernel thread.
// Include it, and link with swap.S.
#include <stdlib.h>

typedef struct thread {
  void **sp;            // where its stack ends, while it waits
  struct thread *next;  // a ring of threads that can run
  void *stack;
  void (*f)(void *);
  void *arg;
} thread;

static thread boot = {.next = &boot};  // the one main() runs on
static thread *run = &boot, *dead;

void swap(void ***save, void **load);
static void reap(void);

void yield(void) {
  thread *me = run;
  run = me->next;
  swap(&me->sp, run->sp);
  reap();
}

static void reap(void) {
  if (!dead) return;
  free(dead->stack);
  free(dead);
  dead = NULL;
}

static void start(void) {
  reap();
  run->f(run->arg);

  thread *me = run, *before = me;
  while (before->next != me) before = before->next;
  before->next = run = me->next;
  dead = me;
  swap(&me->sp, run->sp);  // nobody comes back here
}

enum { STACK = 64 * 1024 };

void spawn(void (*f)(void *), void *arg) {
  thread *t = malloc(sizeof *t);
  void *stack = aligned_alloc(16, STACK);
  void **top = (void **)((char *)stack + STACK);
  // Only here to put start 16 bytes below the top.
  top[-1] = NULL;
  // What ret will take.
  top[-2] = start;
  *t = (thread){.sp = top - 8, .stack = stack, .f = f, .arg = arg};
  t->next = run->next;
  run->next = t;
}
