/* Two processes share 256 pages. Send them to swap, bring them back, and print
 * what each one's page table says about the first page, and how many pages went
 * to the swap device and came from it. Everything else the two own is locked in
 * memory. Needs root, a swap device and version 2 control groups. */
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#define N 256
#define GROUP "/sys/fs/cgroup/shared_page/"

static volatile char *mem;

static void entry(const char *who)
{
        uint64_t e;
        int fd = open("/proc/self/pagemap", O_RDONLY);
        pread(fd, &e, 8, (uintptr_t)mem / 4096 * 8);
        close(fd);
        if (e >> 63)
                printf("  %s: in memory, frame %#lx\n", who, e & ((1ul << 55) - 1));
        else if (e >> 62 & 1)
                printf("  %s: not in memory, slot %lu of swap device %lu\n",
                       who, (e & ((1ul << 55) - 1)) >> 5, e & 31);
}

static long count(const char *file, const char *name)
{
        char key[64]; long v;
        FILE *f = fopen(file, "r");
        while (fscanf(f, "%63s %ld%*[^\n]", key, &v) == 2)
                if (!strcmp(key, name)) { fclose(f); return v; }
        return -1;
}

static void put(const char *file, const char *text)
{
        int fd = open(file, O_WRONLY);
        if (fd < 0 || write(fd, text, strlen(text)) < 0) perror(file);
        close(fd);
}

static int ask[2], done[2];          /* pipes to and from the other process */

static void other(char what)         /* have B do something and wait for it */
{
        fflush(stdout); write(ask[1], &what, 1); read(done[0], &what, 1);
}

static void show(const char *step)
{
        static long out0 = -1, in0;
        long out = count("/proc/vmstat", "pswpout"), in = count("/proc/vmstat", "pswpin");
        if (out0 < 0) out0 = out, in0 = in;
        printf("%s\n", step); entry("A"); other('e');
        printf("  pages written to swap: %ld, read from it: %ld\n", out - out0, in - in0);
}
static void reclaim(void)
{
        for (int i = 0; i < 4; i++) {   /* a used page gets a second chance or two */
                int fd = open(GROUP "memory.reclaim", O_WRONLY);
                write(fd, "2M swappiness=200", 17); close(fd);
        }
}

static void lock_the_rest(void)
{
        char line[300]; unsigned long a, b;
        FILE *f = fopen("/proc/self/maps", "r");
        while (fgets(line, sizeof line, f))
                if (sscanf(line, "%lx-%lx", &a, &b) == 2 && a != (uintptr_t)mem)
                        mlock((void *)a, b - a);
        fclose(f);
}

static void touch(int write)
{
        for (int i = 0; i < N; i++)
                if (write) mem[i * 4096] ^= 1; else (void)mem[i * 4096];
}

int main(void)
{
        mkdir(GROUP, 0755); put(GROUP "cgroup.procs", "0");
        mem = mmap((void *)0x700000000000, N * 4096, 3, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
        for (int i = 0; i < N * 512; i++) ((long *)mem)[i] = i * 2654435761l;
        pipe(ask); pipe(done);
        if (!fork()) {
                char c;
                lock_the_rest();
                while (read(ask[0], &c, 1) == 1) {
                        if (c == 'e') entry("B");
                        if (c == 'r') touch(0);
                        fflush(stdout); write(done[1], &c, 1);
                        if (c == 'q') exit(0);
                }
        }
        lock_the_rest(); other('n');
        show("fork");
        reclaim(); show("reclaim");
        touch(0);                     show("A reads all 256 pages");
        other('r');                   show("B reads them");
        reclaim(); show("reclaim again");
        touch(0); touch(1);           show("A writes to them");
        other('q');
        return 0;
}
