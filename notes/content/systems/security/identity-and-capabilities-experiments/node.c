// node [NEXT ...]: one process of the family tree. Prints its credentials as a line of JSON, tries to
// bind port 80, then runs NEXT, a copy of this program, with the remaining names as its arguments.
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <stdio.h>
#include <sys/auxv.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

int main(int argc, char **argv) {
  FILE *f = fopen("/proc/self/status", "r");
  char line[256], key[8];
  unsigned long long v;
  printf("{");
  while (fgets(line, sizeof line, f))
    if (sscanf(line, "Cap%3s:\t%llx", key, &v) == 2) printf("\"%s\":\"%llx\",", key, v);
  fclose(f);
  int s = socket(AF_INET, SOCK_STREAM, 0), one = 1;
  setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(80), .sin_addr.s_addr = htonl(INADDR_LOOPBACK)};
  int e = bind(s, (void *)&a, sizeof a) ? errno : 0;
  close(s);
  f = fopen(OWNED, "r+");  // a file of root's with mode 0600
  printf("\"ruid\":%d,\"euid\":%d,\"secure\":%lu,\"bind80\":%d,\"rootfile\":%d}\n", getuid(), geteuid(), getauxval(AT_SECURE), e, f != 0);
  fflush(stdout);
  if (argc > 1) {
    if (!fork()) { execv(argv[1], argv + 1); printf("{\"exec\":%d}\n", errno); fflush(stdout); _exit(1); }
    wait(0);
  }
  return 0;
}
