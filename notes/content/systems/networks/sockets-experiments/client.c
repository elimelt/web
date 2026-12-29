/* Sends each line of standard input to port 5432 on a host.
 * Adapted from Computer Networks: A Systems Approach.
 *   gcc -Wall -o client client.c && ./client localhost */
#include <netdb.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static void die(const char *what) {
  perror(what);
  exit(1);
}

/* send may take fewer bytes than it is offered */
static void send_all(int s, const char *p, size_t n) {
  while (n > 0) {
    ssize_t sent = send(s, p, n, MSG_NOSIGNAL);
    if (sent < 0)
      die("send");
    p += sent;
    n -= sent;
  }
}

int main(int argc, char *argv[]) {
  if (argc != 2) {
    fprintf(stderr, "usage: %s host\n", argv[0]);
    return 1;
  }

  struct addrinfo hints = {0}, *res;
  hints.ai_family = AF_INET;
  hints.ai_socktype = SOCK_STREAM;
  int err = getaddrinfo(argv[1], "5432", &hints, &res);
  if (err) {
    fprintf(stderr, "%s\n", gai_strerror(err));
    return 1;
  }

  int s = socket(AF_INET, SOCK_STREAM, 0);
  if (s < 0)
    die("socket");
  if (connect(s, res->ai_addr, res->ai_addrlen) < 0)
    die("connect");
  freeaddrinfo(res);

  char line[256];
  while (fgets(line, sizeof line, stdin))
    send_all(s, line, strlen(line));

  if (close(s) < 0)
    die("close");
  return 0;
}
