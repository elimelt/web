/* zfill FILE TIMES: writes the pages of FILE to /dev/zram0 TIMES over and prints mm_stat. */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
int main(int c, char **v)
{
        static char b[1 << 20] __attribute__((aligned(4096)));
        long at = 0, n; char s[256];
        int z = open("/dev/zram0", O_RDWR | O_DIRECT), m = open("/sys/block/zram0/mm_stat", O_RDONLY);
        for (int i = 0; i < atoi(v[2]); i++) {
                int in = open(v[1], O_RDONLY);
                while ((n = read(in, b, sizeof b) & ~4095) > 0) { if (pwrite(z, b, n, at) != n) return perror("zram"), 1; at += n; }
                close(in);
        }
        n = read(m, s, 255); s[n] = 0; printf("bytes %ld mm_stat %s", at, s);
        return 0;
}
