// role as a variable of its own, not a field behind name.
#include <stdio.h>
#include <string.h>

int main(void) {
    int role = 0;
    char name[16], input[32];
    memset(input, 'A', sizeof input);
    memcpy(name, input, 17 + (long)(&role - &role));
    printf("role at name%+ld\n", (long)((char *)&role - name));
    return 0;
}
