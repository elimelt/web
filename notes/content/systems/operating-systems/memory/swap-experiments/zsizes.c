/* What zram makes of each page: writes the pages of a file to /dev/zram0 one
 * by one and reads after each how many bytes the device holds.
 * zsizes FILE OUT: OUT gets one 16-bit size a page (4096: kept as it is). */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

static void stat3(long *v)
{
        char b[256];
        int fd = open("/sys/block/zram0/mm_stat", O_RDONLY);
        int n = read(fd, b, 255);
        b[n] = 0; close(fd);
        sscanf(b, "%ld %ld %ld %*d %*d %ld %*d %ld", v, v + 1, v + 2, v + 3, v + 4);
}
int main(int c, char **v)
{
        static char p[4096] __attribute__((aligned(4096)));
        long at = 0, was[5], now[5];
        int in = open(v[1], O_RDONLY), z = open("/dev/zram0", O_RDWR | O_DIRECT);
        FILE *out = fopen(v[2], "w");
        stat3(was);
        while (read(in, p, 4096) == 4096) {
                if (pwrite(z, p, 4096, at) != 4096) { perror("zram"); return 1; }
                stat3(now);
                unsigned short s = now[1] - was[1];
                fwrite(&s, 2, 1, out);
                memcpy(was, now, sizeof was); at += 4096;
        }
        fclose(out);
        printf("pages %ld compressed %ld memory %ld same %ld whole %ld\n", at / 4096, now[1], now[2], now[3], now[4]);
        return 0;
}
