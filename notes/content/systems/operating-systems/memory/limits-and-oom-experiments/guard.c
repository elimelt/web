/* guard PARENT CHILD: kill the group CHILD when tasks in
 * PARENT have waited for memory 100 ms out of a second. */
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <unistd.h>

int main(int argc, char **argv) {
  char file[256];
  const char when[] = "some 100000 1000000";
  if (argc < 3) return 2;

  snprintf(file, 256, "%s/memory.pressure", argv[1]);
  struct pollfd p = {open(file, O_RDWR), POLLPRI, 0};
  if (write(p.fd, when, sizeof when) < 0) return 1;
  if (poll(&p, 1, -1) < 0) return 1;

  snprintf(file, 256, "%s/cgroup.kill", argv[2]);
  int kill = open(file, O_WRONLY);
  return write(kill, "1", 1) != 1;
}
