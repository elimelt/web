// The write is in bounds. The object it was meant for is gone.
#include <stdio.h>
#include <stdlib.h>

struct user { char name[16]; int role; };

__attribute__((noipa)) struct user *add(void) {
    struct user *u = malloc(sizeof *u);
    u->role = 0;
    return u;
}

int main(void) {
    struct user *old = add();
    free(old);
    struct user *now = add();
    old->role = 1;   // the bug: old is gone
    printf("role=%d\n", now->role);
    return 0;
}
