#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

/* A target the payload can redirect control to (ret2code). Prints a marker and
   exits 7, so a run that reaches it is unmistakable. */
__attribute__((used, noinline)) void win(void) {
    puts("WIN");
    fflush(stdout);
    _exit(7);
}

__attribute__((noinline)) void vuln(void) {
    char buf[16];
    void *rbp = __builtin_frame_address(0);
    fprintf(stderr, "buf=%p rbp=%p ret=%p win=%p canary=%p\n",
            (void *)buf, rbp, (void *)((char *)rbp + 8), (void *)win,
            (void *)((char *)rbp - 8));
    fflush(stderr);
    read(0, buf, 4096);
}

int main(void) {
    vuln();
    puts("OK");
    fflush(stdout);
    return 0;
}
