// The one-byte write of over.c, but behind a pointer: set() no
// longer knows that name has 16 bytes.
#include <stdio.h>
#include <stdlib.h>

struct user { char name[16]; int role; };

__attribute__((noipa)) void set(char *name, size_t n) {
    name[n] = 'A';
}

int main(int argc, char **argv) {
    struct user u = {0};
    set(u.name, strtoul(argv[1], 0, 10));
    printf("role=%d\n", u.role);
    return 0;
}
