// Prints this process's canary, then a forked child's, then
// that of the same program started again with exec.
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

static unsigned long canary(void) {
    unsigned long c;
    asm("mov %%fs:0x28, %0" : "=r"(c)); // where glibc keeps it
    return c;
}

int main(int argc, char **argv) {
    printf("%-8s %016lx\n", argc > 1 ? argv[1] : "parent", canary());
    fflush(stdout);
    if (argc > 1) return 0;
    for (int i = 0; i < 2; i++) {
        if (fork() == 0) {
            printf("%-8s %016lx\n", "forked", canary());
            return 0;
        }
        wait(NULL);
    }
    execl("/proc/self/exe", argv[0], "exec'd", NULL);
    return 1;
}
