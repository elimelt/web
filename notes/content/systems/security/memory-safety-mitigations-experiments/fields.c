// FORTIFY=3 on one struct: fields.c copy N, or fields.c string N.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct user { char name[16]; int role; };
static char input[256];

__attribute__((noipa)) int with_copy(size_t bytes) {
    struct user u = {0};
    memcpy(u.name, input, bytes);
    asm volatile("" :: "r"(&u) : "memory");
    return u.role;
}

__attribute__((noipa)) int with_string(void) {
    struct user u = {0};
    strcpy(u.name, input);
    asm volatile("" :: "r"(&u) : "memory");
    return u.role;
}

int main(int argc, char **argv) {
    size_t bytes = strtoul(argv[2], 0, 10);
    memset(input, 'A', bytes - 1); // the last byte is the NUL
    int copy = argv[1][0] == 'c';
    printf("role=%d\n", copy ? with_copy(bytes) : with_string());
    return 0;
}
