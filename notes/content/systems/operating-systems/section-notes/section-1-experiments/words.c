#include <stdio.h>

void change(char **s) { *s = "class"; }

int main(void) {
    char *s = "hello";
    char *w = s;

    change(&w);
    printf("s=%s w=%s\n", s, w);
    return 0;
}
