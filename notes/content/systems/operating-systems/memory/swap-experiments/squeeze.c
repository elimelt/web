/* A program too large for its machine. squeeze IDLE BUSY CODE PASSES PAGES [SEED]
 * It fills IDLE MB that it never looks at again and BUSY MB that it uses in
 * every pass, both with copies of the pages in the file PAGES. A pass writes
 * to every busy page and calls every one of CODE MB of functions, each in a
 * new random order. After each pass it prints what the kernel counted. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
#define PG 4096ul
extern char code[];

static const char *want[] = { "pswpin", "pswpout", "zswpin", "zswpout",
        "zswpwb", "pgmajfault", "workingset_refault_anon",
        "workingset_refault_file", "pgpgin", "pgpgout", "swpin_zero", "swpout_zero", "nr_zspages" };
#define NW (sizeof want / sizeof *want)
static long last[NW];

static void counters(long *v)
{
        static char b[32768];
        int fd = open("/proc/vmstat", O_RDONLY), n = 0, k;
        while ((k = read(fd, b + n, sizeof b - 1 - n)) > 0) n += k;
        close(fd); b[n] = 0;
        for (unsigned i = 0; i < NW; i++) {
                char key[64]; snprintf(key, sizeof key, "\n%s ", want[i]);
                char *p = strstr(b, key);
                v[i] = p ? atol(p + strlen(key)) : 0;
        }
}
static long in_memory(char *a, long pages, int fd)
{       /* pagemap: bit 63 present */
        long n = 0; static unsigned long long e[131072];
        pread(fd, e, pages * 8, (unsigned long)a / PG * 8);
        for (long i = 0; i < pages; i++) n += e[i] >> 63;
        return n;
}
static unsigned long seed = 88172645463325252ul;
static unsigned long rnd(void) { seed ^= seed << 13; seed ^= seed >> 7; return seed ^= seed << 17; }
static void shuffle(int *o, long n)
{
        for (long i = 0; i < n; i++) o[i] = i;
        for (long i = n - 1; i > 0; i--) { long j = rnd() % (i + 1); int t = o[i]; o[i] = o[j]; o[j] = t; }
}
static char *region(long mb, const char *file)
{
        long pages = mb * 256, have;
        struct stat s; int fd = open(file, O_RDONLY);
        fstat(fd, &s); have = s.st_size / PG;
        char *a = mmap(0, mb << 20, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        for (long i = 0; i < pages; i++) pread(fd, a + i * PG, PG, i % have * PG);
        posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED); close(fd);
        return a;
}
static void show(const char *path)
{
        char b[4096]; int fd = open(path, O_RDONLY), n = fd < 0 ? 0 : read(fd, b, sizeof b - 1);
        if (n <= 0) return;
        for (int i = 0; i < n; i++) if (b[i] == '\n') b[i] = ' ';
        b[n < 200 ? n : 200] = 0; close(fd);
        printf("file %s %s\n", path, b);
}
static double ms(void)
{
        struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t);
        return t.tv_sec * 1e3 + t.tv_nsec / 1e6;
}
int main(int c, char **v)
{
        long idle = atol(v[1]), busy = atol(v[2]), text = atol(v[3]), passes = atol(v[4]);
        setvbuf(stdout, 0, _IOLBF, 0);
        int fd = open("/proc/self/oom_score_adj", O_WRONLY); write(fd, "1000", 4); close(fd);
        if (c > 6) seed += atol(v[6]) * 1000003;
        int pm = open("/proc/self/pagemap", O_RDONLY);
        long nt = text * 256, nb = busy * 256;
        int *ot = malloc(nt * 4 + 4), *ob = malloc(nb * 4 + 4);
        counters(last);
        char *hot = region(busy, v[5]), *cold = region(idle, v[5]);
        volatile long sum = 0;
        for (long p = 0; p <= passes; p++) {
                double t0 = ms();
                if (p) {
                        shuffle(ot, nt); shuffle(ob, nb);
                        for (long i = 0; i < nt || i < nb; i++) {
                                if (i < nt) sum += ((long (*)(long))(code + ot[i] * PG))(i);
                                if (i < nb) hot[ob[i] * PG + 8] ^= 1;
                        }
                }
                double took = ms() - t0;
                long now[NW]; counters(now);
                printf("pass=%ld ms=%.0f", p, took);
                for (unsigned i = 0; i < NW; i++) { printf(" %s=%ld", want[i], now[i] - (i == NW - 1 ? 0 : last[i])); last[i] = now[i]; }
                printf(" idle_in=%ld busy_in=%ld code_in=%ld\n", in_memory(cold, idle * 256, pm), in_memory(hot, nb, pm), in_memory(code, nt, pm));
        }
        show("/proc/meminfo"); show("/sys/block/zram0/mm_stat");
        const char *z[] = { "pool_total_size", "stored_pages", "stored_incompressible_pages", "written_back_pages", "pool_limit_hit" };
        for (int i = 0; i < 5; i++) { char f[99]; snprintf(f, 99, "/sys/kernel/debug/zswap/%s", z[i]); show(f); }
        return 0;
}
