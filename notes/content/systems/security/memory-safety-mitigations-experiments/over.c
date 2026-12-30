// One bug in two shapes. "over copy N" copies N bytes into a
// 16-byte field; "over index N" writes one byte at offset N of it.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static char input[256];

struct user { char name[16]; int role; };

__attribute__((noinline))
int handle(const char *mode, size_t n) {
    struct user u;
    u.role = 0;
    if (mode[0] == 'c')
        memcpy(u.name, input, n);  // the bug, when n > 16
    else
        u.name[n] = 'A';           // the bug, when n > 15
    asm volatile("" :: "r"(&u) : "memory"); // u may have changed
    int role = u.role;
    printf("role=%d\n", role);
    fflush(stdout);
    return role;
}

int main(int argc, char **argv) {
    memset(input, 'A', sizeof input);
    volatile size_t n = strtoul(argv[2], 0, 10);
    handle(argv[1], n);
    puts("done");
    return 0;
}
