// Linux counts an open file once. A mapping holds one of those references,
// so it also holds the lock, after the descriptor has been closed.
//
//   cc -Wall -o /tmp/lock lock.c && /tmp/lock /tmp/lock.data

#include <fcntl.h>
#include <stdio.h>
#include <sys/file.h>
#include <sys/mman.h>
#include <unistd.h>

static void try_lock(const char *when, int fd) {
    int r = flock(fd, LOCK_EX | LOCK_NB);
    printf("%-13s %s\n", when, r ? "still locked" : "lock taken");
}

int main(int argc, char **argv) {
    const char *path = argv[argc - 1];
    int a = open(path, O_RDWR | O_CREAT, 0600);
    ftruncate(a, 4096);
    flock(a, LOCK_EX);
    void *p = mmap(NULL, 4096, PROT_READ, MAP_SHARED, a, 0);
    close(a);

    int b = open(path, O_RDWR);
    try_lock("after close:", b);
    munmap(p, 4096);
    try_lock("after munmap:", b);
}
