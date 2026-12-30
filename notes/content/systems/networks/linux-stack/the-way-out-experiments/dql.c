// Runs the kernel's own lib/dynamic_queue_limits.c as a program.
// Reads lines "q <bytes>" (queued), "c <bytes>" (completed), "t <jiffies>" (time
// passes) and "r" (a fresh queue), and prints limit and room after each c or r.
// Build: gcc -O2 -DDQL_C='"<linux>/lib/dynamic_queue_limits.c"' -DDQL_H='"<linux>/include/linux/dynamic_queue_limits.h"' -Istubs -o dql dql.c
#include <limits.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define __KERNEL__
#define BITS_PER_LONG 64
#define BIT_MASK(n) (1ul << ((n) % 64))
#define ____cacheline_aligned_in_smp
#define READ_ONCE(x) (x)
#define WRITE_ONCE(x, v) ((x) = (v))
#define smp_rmb()
#define smp_wmb()
#define barrier()
#define unlikely(x) (x)
#define likely(x) (x)
#define WARN_ON_ONCE(x) (x)
#define BUG_ON(x) do { if (x) abort(); } while (0)
#define EXPORT_SYMBOL(x)
#define max(a, b) ((a) > (b) ? (a) : (b))
#define max_t(t, a, b) ((t)(a) > (t)(b) ? (t)(a) : (t)(b))
#define clamp(v, lo, hi) ((v) < (lo) ? (lo) : (v) > (hi) ? (hi) : (v))
#define time_after(a, b) ((long)((b) - (a)) < 0)
#define time_before(a, b) time_after(b, a)
#define time_after_eq(a, b) ((long)((a) - (b)) >= 0)
#define time_before_eq(a, b) time_after_eq(b, a)
#define test_bit(n, m) ((m)[(n) / 64] >> ((n) % 64) & 1)
#define trace_dql_stall_detected(...)
static unsigned long jiffies = 1000000;
#include DQL_H
#include DQL_C

int main(void)
{
	struct dql q; char op; unsigned long n;
	memset(&q, 0, sizeof q);
	dql_init(&q, 1000);
	while (scanf(" %c", &op) == 1) {
		if (op != 'r' && scanf("%lu", &n) != 1) return 1;
		if (op == 'q') dql_queued(&q, n);
		if (op == 't') jiffies += n;
		if (op == 'c') dql_completed(&q, n);
		if (op == 'r') { memset(&q, 0, sizeof q); dql_init(&q, 1000); }
		if (op == 'c' || op == 'r') printf("%u %d\n", q.limit, dql_avail(&q));
	}
}
