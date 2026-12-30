// Three ways for one wrong address to reach a program that has nothing to do
// with it: a pointer in a process, a pointer in the kernel, and an address
// that a process hands to a device. Runs as init in a virtual machine whose
// PCI device is QEMU's "edu", which can copy memory by itself.
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/wait.h>
#include <unistd.h>

static uint64_t physical(pid_t pid, void *at) {
  char name[64];
  uint64_t entry = 0;
  sprintf(name, "/proc/%d/pagemap", pid);
  int fd = open(name, O_RDONLY);
  pread(fd, &entry, 8, (uintptr_t)at / 4096 * 8);
  close(fd);
  return (entry & ((1ull << 55) - 1)) * 4096 + (uintptr_t)at % 4096;
}

// The bystander: holds a word, and says what it holds when asked.
static char *word;
static int ask[2], answer[2];
static pid_t bystander(void) {
  pipe(ask), pipe(answer);
  pid_t pid = fork();
  if (pid) return pid;
  strcpy(word, "fine");  // a private page of its own from here on
  for (char c; write(answer[1], word, 8), read(ask[0], &c, 1) == 1;) ;
  _exit(0);
}
static void report(const char *what) {
  char now[8];
  write(ask[1], "?", 1);
  read(answer[0], now, 8);
  printf("%s  bystander's word: %s\n", what, now);
}

static void wait_dma(volatile uint32_t *reg) { while (reg[0x98 / 4] & 1) usleep(1000); }
static void copy(volatile uint32_t *reg, uint64_t from, uint64_t to, int out) {
  *(volatile uint64_t *)(reg + 0x80 / 4) = from;
  *(volatile uint64_t *)(reg + 0x88 / 4) = to;
  *(volatile uint64_t *)(reg + 0x90 / 4) = 8;
  *(volatile uint64_t *)(reg + 0x98 / 4) = 1 | (out ? 2 : 0);
  wait_dma(reg);
}

int main(void) {
  mount("proc", "/proc", "proc", 0, 0);
  mount("sys", "/sys", "sysfs", 0, 0);
  setvbuf(stdout, 0, _IONBF, 0);
  word = mmap(0, 4096, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
  char first[8];
  int status;

  for (int way = 0; way < 3; way++) {
    pid_t pid = bystander();
    read(answer[0], first, 8);
    uint64_t target = physical(pid, word);
    pid_t bug = fork();
    if (!bug) {
      if (way == 0) {  // the same address, used as a pointer in a process
        strcpy((char *)target, "OOPS");
      } else if (way == 1) {  // a kernel module
        char args[64];
        sprintf(args, "phys=%llu", (unsigned long long)target);
        int fd = open("/stray.ko", O_RDONLY);
        if (syscall(SYS_finit_module, fd, args, 0)) perror("load"), _exit(1);
      } else {  // a driver in a process, and its device
        const char *dev = "/sys/bus/pci/devices/0000:00:04.0/";
        char name[128];
        sprintf(name, "%senable", dev);
        write(open(name, O_WRONLY), "1", 1);
        sprintf(name, "%sconfig", dev);
        uint16_t command = 0;
        int fd = open(name, O_RDWR);
        pread(fd, &command, 2, 4);
        command |= 4;  // let the device start copies
        pwrite(fd, &command, 2, 4);
        sprintf(name, "%sresource0", dev);
        volatile uint32_t *reg = mmap(0, 1 << 20, PROT_READ | PROT_WRITE, MAP_SHARED, open(name, O_RDWR), 0);
        if (reg == MAP_FAILED) perror("map"), _exit(1);
        strcpy(word, "OOPS");  // the driver's own page
        copy(reg, physical(getpid(), word), 0x40000, 0);
        copy(reg, 0x40000, target, 1);
      }
      _exit(0);
    }
    waitpid(bug, &status, 0);
    static const char *ways[] = {"pointer in a process:", "pointer in the kernel:", "address for a device: "};
    char end[40];
    if (WIFSIGNALED(status)) sprintf(end, "killed (%s)", strsignal(WTERMSIG(status)));
    else sprintf(end, "exit %d", WEXITSTATUS(status));
    char line[128];
    sprintf(line, "%-22s  writer: %-28s", ways[way], end);
    report(line);
    kill(pid, SIGKILL), waitpid(pid, 0, 0);
  }
  printf("done\n");
  reboot(RB_AUTOBOOT);
}
