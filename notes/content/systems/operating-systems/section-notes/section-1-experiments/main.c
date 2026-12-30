#include <stdio.h>

// defined in count.c
extern int total;
int bump(void);

int main(void) {
    bump();
    bump();
    int calls = bump();
    printf("%d calls, total %d\n", calls, total);
    return 0;
}
