// Counts page requests, and how often one of them had to take the zone lock to refill a per-CPU list.
// Everything is counted twice: for the whole machine, and for the processes whose group is GROUP.
#include <linux/bpf.h>
#include <bpf/bpf_helpers.h>
#include <bpf/bpf_tracing.h>

char LICENSE[] SEC("license") = "GPL";
enum { ALLOCS, ALLOC_PAGES, REFILLS, REFILL_BLOCKS, REFILL_PAGES, UNUSED, FREES, FREE_PAGES, DRAINS, DRAIN_PAGES,
       BY_ORDER = 16, REFILL_SIZE = 32, RUN = 47, COUNTERS = 48, GROUP = 4242 };
struct {
	__uint(type, BPF_MAP_TYPE_PERCPU_ARRAY);
	__uint(max_entries, 2 * COUNTERS);
	__type(key, __u32);
	__type(value, __u64);
} n SEC(".maps");

static __always_inline void add(__u32 k, __u64 v)
{
	__u64 *p = bpf_map_lookup_elem(&n, &k);
	if (p)
		*p += v;
	if (bpf_get_current_uid_gid() >> 32 != GROUP)
		return;
	k += COUNTERS;
	p = bpf_map_lookup_elem(&n, &k);
	if (p)
		*p += v;
}

SEC("tp_btf/mm_page_alloc")
int BPF_PROG(on_alloc, void *page, unsigned int order, unsigned int gfp, int mt)
{
	__u32 k = RUN, b = 0;
	__u64 *run = bpf_map_lookup_elem(&n, &k);

	if (run && *run) {		/* the refill before this page has ended: how many blocks did it bring? */
		for (int i = 0; i < 12; i++)
			if (*run >> i)
				b = i;
		add(REFILL_SIZE + b, 1);
		*run = 0;
	}
	add(ALLOCS, 1);
	add(ALLOC_PAGES, 1ULL << (order & 15));
	add(BY_ORDER + (order & 15), 1);
	return 0;
}

SEC("tp_btf/mm_page_free")
int BPF_PROG(on_free, void *page, unsigned int order)
{
	add(FREES, 1);
	add(FREE_PAGES, 1ULL << (order & 15));
	return 0;
}

/* Fires under the zone lock for every block that leaves the free lists. Blocks of one refill come back to back:
 * a CPU can't start the next refill before it has handed out a page, so a run of these is one hold of the lock. */
SEC("tp_btf/mm_page_alloc_zone_locked")
int BPF_PROG(on_locked, void *page, unsigned int order, int mt, int refill)
{
	__u32 k = RUN;
	__u64 *run = bpf_map_lookup_elem(&n, &k);

	add(REFILL_BLOCKS, 1);
	add(REFILL_PAGES, 1ULL << (order & 15));
	if (run && !(*run)++)
		add(REFILLS, 1);
	return 0;
}

SEC("tp_btf/mm_page_pcpu_drain")
int BPF_PROG(on_drain, void *page, unsigned int order, int mt)
{
	add(DRAIN_PAGES, 1ULL << (order & 15));
	return 0;
}
