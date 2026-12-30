// SPDX-License-Identifier: GPL-2.0
/*
 * slab_lab.c: included at the end of mm/slub.c in a test kernel, 6.18 or 7.4.
 * Write a command to /proc/slab_lab, then read the result from the same file.
 *
 *   run SIZE N ORDER KEEP   a new cache; N allocations, then frees in ORDER
 *                           (same, back, mixed), keeping every KEEPth object;
 *                           an optional fifth number allocates that many again
 *                           and frees them
 *   hand SIZE N BATCH       allocate on cpu 0, free on cpu 1, BATCH at a time
 *   page N                  N pairs of alloc_page and __free_page
 *   map CACHE               every slab of a cache, one letter per object
 *
 * Costs are differences of rdtsc. Under qemu -icount shift=0 that counts
 * instructions. An operation during which an interrupt came is marked 1.
 */
#include <linux/version.h>
#include <linux/proc_fs.h>
#include <linux/vmalloc.h>
#include <linux/dcache.h>
#include <linux/workqueue.h>
#include <linux/kernel_stat.h>
#include <linux/prandom.h>
#include <asm/tsc.h>
#include <asm/hardirq.h>

#define SHEAVES (LINUX_VERSION_CODE >= KERNEL_VERSION(7, 0, 0))
#define LAB_BUF (24UL << 20)
static char *lab_buf;
static size_t lab_len;
#define out(...) (lab_len += scnprintf(lab_buf + lab_len, LAB_BUF - lab_len, __VA_ARGS__))

struct lab_state { long slabs, partial; int main, spare, full, empty; };

static void lab_look(struct kmem_cache *s, struct lab_state *st)
{
	struct kmem_cache_node *n = get_node(s, numa_node_id());

	*st = (struct lab_state){ node_nr_slabs(n), n->nr_partial, -1, -1, -1, -1 };
#if SHEAVES
	{
		struct slub_percpu_sheaves *pcs = this_cpu_ptr(s->cpu_sheaves);
		struct node_barn *barn = get_barn(s);

		st->main = pcs->main ? pcs->main->size : -1;
		st->spare = pcs->spare ? pcs->spare->size : -1;
		st->full = barn ? barn->nr_full : -1;
		st->empty = barn ? barn->nr_empty : -1;
	}
#endif
}

static unsigned long lab_irqs(void)
{
	int cpu = raw_smp_processor_id();

	return kstat_cpu_irqs_sum(cpu) + arch_irq_stat_cpu(cpu);
}

static u64 lab_empty(void)
{
	u64 best = ~0ULL, a, b;

	for (int i = 0; i < 100; i++) {
		a = rdtsc(); barrier(); b = rdtsc();
		best = min(best, b - a);
	}
	return best;
}

static struct kmem_cache *lab_cache(unsigned int size)
{
	return kmem_cache_create("slab_lab", size, 0, SLAB_NO_MERGE, NULL);
}

static void lab_op(char kind, struct kmem_cache *s, void *p, u64 t, bool irq)
{
	struct lab_state st;

	preempt_disable();
	lab_look(s, &st);
	preempt_enable();
	out("%c %llu %d %lx %ld %ld %d %d %d %d\n", kind, t, irq,
	    page_to_pfn(virt_to_page(slab_address(virt_to_slab(p)))),
	    st.slabs, st.partial, st.main, st.spare, st.full, st.empty);
}

static void lab_give(char kind, struct kmem_cache *s, void *p, u64 zero)
{
	unsigned long pfn = page_to_pfn(virt_to_page(slab_address(virt_to_slab(p))));
	unsigned long q = lab_irqs();
	struct lab_state st;
	u64 a, b;

	a = rdtsc(); barrier();
	kmem_cache_free(s, p);
	barrier(); b = rdtsc();
	preempt_disable();
	lab_look(s, &st);
	preempt_enable();
	out("%c %llu %d %lx %ld %ld %d %d %d %d\n", kind, b - a - zero, lab_irqs() != q, pfn,
	    st.slabs, st.partial, st.main, st.spare, st.full, st.empty);
}

static void lab_run(unsigned int size, int n, const char *order, int keep, int again)
{
	struct kmem_cache *s = lab_cache(size);
	void **p = vmalloc(array_size(n, sizeof(void *)));
	u64 zero = lab_empty(), a, b;
	unsigned long q;
	struct rnd_state rnd;
	int m = 0;

	out("# run size=%u n=%d order=%s keep=%d objects=%u pages=%u sheaf=%d min_partial=%lu cpus=%d\n",
	    size, n, order, keep, oo_objects(s->oo), 1 << oo_order(s->oo),
#if SHEAVES
	    s->sheaf_capacity,
#else
	    0,
#endif
	    s->min_partial, num_online_cpus());
	for (int i = 0; i < n; i++) {
		q = lab_irqs();
		a = rdtsc(); barrier();
		p[i] = kmem_cache_alloc(s, GFP_KERNEL);
		barrier(); b = rdtsc();
		lab_op('a', s, p[i], b - a - zero, lab_irqs() != q);
	}
	for (int i = 0; i < n; i++)		/* the ones to give back */
		if (!keep || i % keep) {
			swap(p[m], p[i]);
			m++;
		}
	/* swapping keeps the order of p[0..m): each kept object moves right */
	prandom_seed_state(&rnd, 7);
	if (!strcmp(order, "back"))
		for (int i = 0; i < m / 2; i++)
			swap(p[i], p[m - 1 - i]);
	if (!strcmp(order, "mixed"))
		for (int i = m - 1; i > 0; i--) {
			int j = prandom_u32_state(&rnd) % (i + 1);

			swap(p[i], p[j]);
		}
	for (int i = 0; i < m; i++)
		lab_give('f', s, p[i], zero);
	again = min(again, m);
	for (int i = 0; i < again; i++) {
		q = lab_irqs();
		a = rdtsc(); barrier();
		p[i] = kmem_cache_alloc(s, GFP_KERNEL);
		barrier(); b = rdtsc();
		lab_op('b', s, p[i], b - a - zero, lab_irqs() != q);
	}
	for (int i = 0; i < again; i++)
		lab_give('g', s, p[i], zero);
	{
		struct slabinfo si;
		struct lab_state st;

		get_slabinfo(s, &si);
		out("# slabinfo active_objs=%lu num_objs=%lu slabs=%lu\n", si.active_objs, si.num_objs, si.num_slabs);
		kmem_cache_shrink(s);
		get_slabinfo(s, &si);
		preempt_disable(); lab_look(s, &st); preempt_enable();
		out("# after shrink active_objs=%lu num_objs=%lu slabs=%lu\n", si.active_objs, si.num_objs, si.num_slabs);
	}
	for (int i = m; i < n; i++)
		kmem_cache_free(s, p[i]);
	kmem_cache_destroy(s);
	vfree(p);
}

struct lab_hand { struct kmem_cache *s; void **p; int n; u64 zero, sum; int clean; };

static long lab_hand_alloc(void *v)
{
	struct lab_hand *h = v;

	for (int i = 0; i < h->n; i++) {
		unsigned long q = lab_irqs();
		u64 a = rdtsc(), b;

		barrier(); h->p[i] = kmem_cache_alloc(h->s, GFP_KERNEL); barrier();
		b = rdtsc();
		if (lab_irqs() == q) { h->sum += b - a - h->zero; h->clean++; }
	}
	return 0;
}

static long lab_hand_free(void *v)
{
	struct lab_hand *h = v;

	for (int i = 0; i < h->n; i++) {
		unsigned long q = lab_irqs();
		u64 a = rdtsc(), b;

		barrier(); kmem_cache_free(h->s, h->p[i]); barrier();
		b = rdtsc();
		if (lab_irqs() == q) { h->sum += b - a - h->zero; h->clean++; }
	}
	return 0;
}

static void lab_handover(unsigned int size, int n, int batch, int to)
{
	struct lab_hand h = { .s = lab_cache(size), .n = batch, .zero = lab_empty() };

	h.p = vmalloc(array_size(batch, sizeof(void *)));
	out("# hand size=%u n=%d batch=%d free_on_cpu=%d\n", size, n, batch, to);
	for (int r = 0; r < n / batch; r++) {
		u64 al, fr; int ca, cf;

		h.sum = h.clean = 0; work_on_cpu(0, lab_hand_alloc, &h); al = h.sum; ca = h.clean;
		h.sum = h.clean = 0; work_on_cpu(to, lab_hand_free, &h); fr = h.sum; cf = h.clean;
		out("h %d %llu %d %llu %d\n", r, al, ca, fr, cf);
	}
	vfree(h.p);
	kmem_cache_destroy(h.s);
}

static void lab_pages(int n)
{
	u64 zero = lab_empty(), a, b, c;

	for (int i = 0; i < n; i++) {
		struct page *pg;

		a = rdtsc(); barrier(); pg = alloc_page(GFP_KERNEL); barrier(); b = rdtsc();
		barrier(); __free_page(pg); barrier(); c = rdtsc();
		out("p %llu %llu\n", b - a - zero, c - b - zero);
	}
}

static void lab_mark(struct slab *slab, char *m, void **p, int n)
{
	for (int i = 0; i < n; i++)
		if (virt_to_slab(p[i]) == slab)
			m[obj_to_index(slab->slab_cache, slab, p[i])] = 's';
}

static void lab_slab(struct kmem_cache *s, struct slab *slab, bool dentries)
{
	static char m[MAX_OBJS_PER_PAGE + 1];
	void *base = slab_address(slab), *f;
	int n = slab->objects, cpu;

	for (int i = 0; i < n; i++) {
		m[i] = 'u';
		if (dentries) {
			struct dentry *d = base + i * s->size;

			m[i] = d_count(d) > 0 ? 'o' : (d->d_flags & DCACHE_LRU_LIST) ? 'l' : 'z';
		}
	}
	m[n] = 0;
	for (f = slab->freelist; f; f = get_freepointer(s, f))
		m[obj_to_index(s, slab, f)] = '.';
	for_each_possible_cpu(cpu) {
#if SHEAVES
		struct slub_percpu_sheaves *pcs = per_cpu_ptr(s->cpu_sheaves, cpu);

		if (pcs->main) lab_mark(slab, m, pcs->main->objects, pcs->main->size);
		if (pcs->spare) lab_mark(slab, m, pcs->spare->objects, pcs->spare->size);
		if (pcs->rcu_free) lab_mark(slab, m, pcs->rcu_free->objects, pcs->rcu_free->size);
#else
		struct kmem_cache_cpu *c = per_cpu_ptr(s->cpu_slab, cpu);

		if (c->slab == slab)
			for (f = c->freelist; f; f = get_freepointer(s, f))
				m[obj_to_index(s, slab, f)] = 's';
#endif
	}
#if SHEAVES
	{
		struct node_barn *barn = get_barn_node(s, slab_nid(slab));
		struct slab_sheaf *sh;

		if (barn)
			list_for_each_entry(sh, &barn->sheaves_full, barn_list)
				lab_mark(slab, m, sh->objects, sh->size);
	}
#endif
	out("m %lx %d %s\n", page_to_pfn(slab_page(slab)), slab_order(slab), m);
}

static void lab_map(const char *name)
{
	struct kmem_cache *s;
	bool dentries = !strcmp(name, "dentry");

	mutex_lock(&slab_mutex);
	list_for_each_entry(s, &slab_caches, list) {
		if (strcmp(s->name, name))
			continue;
		out("# map %s size=%u objects=%u pages=%u\n", name, s->size, oo_objects(s->oo), 1 << oo_order(s->oo));
		preempt_disable();
		for (unsigned long pfn = 0; pfn < max_pfn; pfn++) {
			struct page *page = pfn_to_online_page(pfn);

			if (!page || PageTail(page) || !PageSlab(page))
				continue;
			if (page_slab(page)->slab_cache == s)
				lab_slab(s, page_slab(page), dentries);
		}
		preempt_enable();
	}
	mutex_unlock(&slab_mutex);
}

static ssize_t lab_write(struct file *f, const char __user *u, size_t len, loff_t *pos)
{
	char cmd[128], a[64] = "";
	int x = 0, y = 0, z = 0, k = 0, w = 0;

	if (len >= sizeof(cmd) || copy_from_user(cmd, u, len))
		return -EINVAL;
	cmd[len] = 0;
	if (!lab_buf)
		lab_buf = vmalloc(LAB_BUF);
	lab_len = 0;
	if (sscanf(cmd, "run %d %d %63s %d %d", &x, &y, a, &k, &w) >= 4) lab_run(x, y, a, k, w);
	else if (sscanf(cmd, "hand %d %d %d %d", &x, &y, &z, &k) == 4) lab_handover(x, y, z, k);
	else if (sscanf(cmd, "page %d", &x) == 1) lab_pages(x);
	else if (sscanf(cmd, "map %63s", a) == 1) lab_map(a);
	else return -EINVAL;
	return len;
}

static ssize_t lab_read(struct file *f, char __user *u, size_t len, loff_t *pos)
{
	return simple_read_from_buffer(u, len, pos, lab_buf, lab_len);
}

static const struct proc_ops lab_ops = { .proc_read = lab_read, .proc_write = lab_write, .proc_lseek = default_llseek };

static int __init lab_init(void)
{
	proc_create("slab_lab", 0600, NULL, &lab_ops);
	return 0;
}
late_initcall(lab_init);
