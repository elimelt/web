// Linux counts an address space twice. An open /proc/PID/mem keeps the
// kernel's record of it (mm_count), not the memory (mm_users).
//
//   cc -Wall -o /tmp/dead-memory dead-memory.c && /tmp/dead-memory

#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <sys/wait.h>
#include <unistd.h>

static char text[] = "still here";

int main(void) {
    pid_t child = fork();
    if (child == 0) for (;;) pause();

    char path[32], got[sizeof text];
    snprintf(path, sizeof path, "/proc/%d/mem", child);
    int fd = open(path, O_RDONLY);
    printf("alive: read %zd bytes\n", pread(fd, got, sizeof got, (off_t)text));
    kill(child, SIGKILL);
    waitpid(child, NULL, 0);
    printf("dead:  read %zd bytes\n", pread(fd, got, sizeof got, (off_t)text));
}
