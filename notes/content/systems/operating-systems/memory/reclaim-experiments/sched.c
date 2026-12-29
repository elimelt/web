/* sched: runs a schedule of reads inside a memory cgroup and records which pages of the hot file stay cached.
 *
 *   sched [-l LIMIT_MB] [-H HOT_MB] [-e EVERY_MB] [-f FLUSH_MB] [-p US_PER_MB] [-R] [-n] DIR STEP...
 *
 * Steps: h        read DIR/hot once, from the start, and time it
 *        m        touch each page of DIR/hot through a mapping instead (the mapping is made and removed again)
 *        bN       read the first N MB of DIR/next once, a second file with its own record
 *        sN       read the next N MB of DIR/scan
 *        aN       write N MB of new anonymous memory
 *        E        print the kernel's reclaim counters
 *        wN       wait N ms
 *        F        read memory.stat, which makes the kernel bring the group's counters up to date
 *        L        print the group's real list sizes, from /proc/kpageflags (does not touch the counters)
 *        G        print the generations in debugfs lru_gen
 *
 * -e  look at the hot file every N MB of a scan (mincore: does not count as a use and flushes nothing)
 * -f  read memory.stat every N MB of a scan
 * -p  wait so that a scan takes at least this long per MB
 * -R  open the files with POSIX_FADV_RANDOM: no readahead, so folios of one page
 * -D  read the scan file with RWF_DONTCACHE: its pages leave the cache again after the read
 * -n  no group: stay where we were started (global reclaim)
 * Lines on stdout: "NAME key=value ..." with t in ms since the start. cgroup v1 and v2. Needs root. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <sys/uio.h>
#include <time.h>
#include <unistd.h>

#define MB (1 << 20)
#define PG 4096
static int dontcache;
#ifndef RWF_DONTCACHE
#define RWF_DONTCACHE 0x80
#endif
static int limit = 128, hotmb = 64, every = 8, flush, pace, randomly, nogroup, v2;
static char cg[256], *dir, *buf;
static int hot, scan, next, nextmb;
static long at;                 /* next MB of the scan file */
static void *hotmap, *nextmap;
static unsigned char *in;
static uint64_t cgino;

static void die(const char *s) { perror(s); exit(1); }
static double ms(void) {
	static double t0; struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
	double x = t.tv_sec * 1e3 + t.tv_nsec / 1e6; if (!t0) t0 = x; return x - t0;
}
static void put(const char *f, const char *v) {
	char p[300]; snprintf(p, sizeof p, "%s/%s", cg, f);
	int d = open(p, O_WRONLY); if (d < 0 || write(d, v, strlen(v)) < 0) die(p); close(d);
}
static int slurp(const char *p, char *b, int n) {
	int d = open(p, O_RDONLY), r, k = 0; if (d < 0) return 0;
	while (k < n - 1 && (r = read(d, b + k, n - 1 - k)) > 0) k += r;
	b[k] = 0; close(d); return k;
}
static long field(const char *b, const char *k) {
	int n = strlen(k);
	for (const char *p = b; p && *p; p = strchr(p, '\n') ? strchr(p, '\n') + 1 : 0)
		if (!strncmp(p, k, n) && p[n] == ' ') return atol(p + n + 1);
	return -1;
}
static char sb[1 << 16];
static void stat_flush(void) { char p[300]; snprintf(p, sizeof p, "%s/memory.stat", cg); slurp(p, sb, sizeof sb); }

static double cached(void *p, int mbs, char *map) {
	if (mincore(p, (size_t)mbs * MB, in)) die("mincore");
	long sum = 0;
	for (int i = 0; i < mbs; i++) {
		int k = 0; for (int j = 0; j < MB / PG; j++) k += in[i * (MB / PG) + j] & 1;
		sum += k; map[i] = k == 0 ? '.' : k == MB / PG ? '#' : '0' + k * 10 / (MB / PG); map[i + 1] = 0;
	}
	return (double)sum / mbs / (MB / PG);
}
static void look(long mb) {
	char map[1025]; double x = cached(hotmap, hotmb, map);
	printf("look t=%.1f scanned=%ld hot=%.4f map=%s", ms(), mb, x, map);
	if (nextmb) { x = cached(nextmap, nextmb, map); printf(" next=%.4f nextmap=%s", x, map); }
	puts("");
}
static void lists(void) {
	/* real sizes: every page frame's flags, and the cgroup that owns it */
	int a = open("/proc/kpageflags", O_RDONLY), c = open("/proc/kpagecgroup", O_RDONLY);
	if (a < 0 || c < 0) return;
	static uint64_t f[8192], g[8192]; long act = 0, inact = 0, big = 0, anon = 0, off = 0; int r;
	while ((r = pread(a, f, sizeof f, off)) > 0) {
		if (pread(c, g, r, off) != r) break;
		for (int i = 0; i < r / 8; i++) {
			if (!(f[i] >> 5 & 1) || (!nogroup && g[i] != cgino)) continue;
			if (f[i] >> 12 & 1) { anon++; continue; }
			if (f[i] >> 6 & 1) act++; else inact++;
			if (f[i] >> 15 & 1 || f[i] >> 16 & 1) big++;
		}
		off += r;
	}
	close(a); close(c);
	printf("lists t=%.1f active=%.2f inactive=%.2f anon=%.2f compound=%.2f\n", ms(), act / 256., inact / 256., anon / 256., big / 256.);
}
static void gens(void) {
	static char b[1 << 16]; char *p; int ours = 0;
	if (!slurp("/sys/kernel/debug/lru_gen", b, sizeof b)) return;
	for (p = strtok(b, "\n"); p; p = strtok(0, "\n")) {
		if (!strncmp(p, "memcg", 5)) ours = !!strstr(p, "/reclaim");
		else if (ours && !strstr(p, "node")) printf("gen t=%.1f %s\n", ms(), p);
	}
}
static double readmb(int fd, long mb) {
	double a = ms();
	for (int k = 0; k < MB;) { struct iovec v = { buf, MB - k };
		int r = preadv2(fd, &v, 1, mb * MB + k, dontcache && fd == scan ? RWF_DONTCACHE : 0); if (r <= 0) die("read"); k += r; }
	return ms() - a;
}
static void events(const char *name) {
	static char b[1 << 16]; slurp("/proc/vmstat", b, sizeof b);
	static const char *k[] = { "pgscan_kswapd", "pgscan_direct", "pgsteal_kswapd", "pgsteal_direct", "pgrefill", "pgactivate",
		"pgdeactivate", "workingset_refault_file", "workingset_activate_file", "workingset_restore_file", 0 };
	printf("events t=%.1f at=%s", ms(), name);
	for (int i = 0; k[i]; i++) printf(" %s=%ld", k[i], field(b, k[i]));
	puts("");
}
static void step(char *s) {
	int n = atoi(s + 1); long base = at; double t;
	switch (*s) {
	case 'h': t = ms(); for (int i = 0; i < hotmb; i++) readmb(hot, i);
		printf("hot t=%.1f took=%.2f\n", ms(), ms() - t); look(at); break;
	case 'm': { t = ms(); char *p = mmap(0, (size_t)hotmb * MB, PROT_READ, MAP_SHARED, hot, 0); long x = 0;
		for (long i = 0; i < (long)hotmb * MB; i += PG) x += ((volatile char *)p)[i];
		munmap(p, (size_t)hotmb * MB); printf("hot t=%.1f took=%.2f\n", ms(), ms() - t); look(at); break; }
	case 'b': nextmb = n; t = ms(); for (int i = 0; i < n; i++) readmb(next, i);
		printf("next t=%.1f took=%.2f\n", ms(), ms() - t); look(at); events("next"); break;
	case 's': for (int i = 1; i <= n; i++, at++) {
			t = readmb(scan, at);
			if (pace && t * 1000 < pace) usleep(pace - t * 1000);
			if (flush && i % flush == 0) stat_flush();
			if (i % every == 0 || i == n) look(base + i);
		} break;
	case 'a': memset(mmap(0, (size_t)n * MB, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0), 1, (size_t)n * MB); break;
	case 'E': events("E"); break;
	case 'w': usleep(n * 1000); break;
	case 'F': stat_flush(); break;
	case 'L': lists(); break;
	case 'G': gens(); break;
	default: fprintf(stderr, "step %s?\n", s); exit(1);
	}
}
int main(int c, char **v) {
	int o, st;
	while ((o = getopt(c, v, "+l:H:e:f:p:RnD")) > 0) switch (o) {
		case 'l': limit = atoi(optarg); break; case 'H': hotmb = atoi(optarg); break;
		case 'e': every = atoi(optarg); break; case 'f': flush = atoi(optarg); break;
		case 'p': pace = atoi(optarg); break; case 'R': randomly = 1; break; case 'n': nogroup = 1; break; case 'D': dontcache = 1; break;
		default: return 1; }
	dir = v[optind++]; setvbuf(stdout, 0, _IOLBF, 0); ms();
	v2 = !access("/sys/fs/cgroup/cgroup.controllers", F_OK);
	snprintf(cg, sizeof cg, "%s/reclaim-%d", v2 ? "/sys/fs/cgroup" : "/sys/fs/cgroup/memory", getpid());
	if (!nogroup) {
		struct stat s; if (mkdir(cg, 0755) || stat(cg, &s)) die(cg);
		cgino = s.st_ino; char b[32]; snprintf(b, sizeof b, "%ld", (long)limit * MB);
		put(v2 ? "memory.max" : "memory.limit_in_bytes", b);
	}
	char p[300]; snprintf(p, sizeof p, "%s/hot", dir); if ((hot = open(p, O_RDONLY)) < 0) die(p);
	snprintf(p, sizeof p, "%s/scan", dir); if ((scan = open(p, O_RDONLY)) < 0) die(p);
	snprintf(p, sizeof p, "%s/next", dir); if ((next = open(p, O_RDONLY)) < 0) die(p);
	for (int i = 0; i < 3; i++) { int f = i == 0 ? hot : i == 1 ? scan : next; fsync(f); posix_fadvise(f, 0, 0, POSIX_FADV_DONTNEED);
		if (randomly) posix_fadvise(f, 0, 0, POSIX_FADV_RANDOM); }
	buf = aligned_alloc(PG, MB); memset(buf, 1, MB);
	in = malloc(1024 * (MB / PG)); memset(in, 0, 1024 * (MB / PG));
	hotmap = mmap(0, (size_t)hotmb * MB, PROT_READ, MAP_SHARED, hot, 0); 
	nextmap = mmap(0, 256 * MB, PROT_READ, MAP_SHARED, next, 0); if (hotmap == MAP_FAILED || nextmap == MAP_FAILED) die("mmap");
	pid_t kid = fork();
	if (!kid) {
		char b[32]; snprintf(b, sizeof b, "%d", getpid()); if (!nogroup) put("cgroup.procs", b);
		events("start");
		for (int i = optind; i < c; i++) step(v[i]);
		if (!nogroup) { stat_flush(); printf("stat t=%.1f active=%.2f inactive=%.2f\n", ms(),
			field(sb, v2 ? "active_file" : "total_active_file") / (double)MB, field(sb, v2 ? "inactive_file" : "total_inactive_file") / (double)MB); }
		events("end"); exit(0);
	}
	waitpid(kid, &st, 0);
	if (!nogroup) { posix_fadvise(hot, 0, 0, POSIX_FADV_DONTNEED); posix_fadvise(scan, 0, 0, POSIX_FADV_DONTNEED);
		posix_fadvise(next, 0, 0, POSIX_FADV_DONTNEED); if (rmdir(cg)) perror("rmdir"); }
	return st != 0;
}
