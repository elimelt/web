/* Prints whatever arrives on port 5432, one connection at a time, and
 * answers with the number of bytes it read.
 * Adapted from Computer Networks: A Systems Approach.
 *   gcc -Wall -o server server.c && ./server */
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <unistd.h>

static void die(const char *what) {
  perror(what);
  exit(1);
}

int main(void) {
  int l = socket(AF_INET, SOCK_STREAM, 0);
  if (l < 0)
    die("socket");

  int on = 1;
  setsockopt(l, SOL_SOCKET, SO_REUSEADDR, &on, sizeof on);

  struct sockaddr_in addr = {0};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_ANY);
  addr.sin_port = htons(5432);
  if (bind(l, (struct sockaddr *)&addr, sizeof addr) < 0)
    die("bind");

  if (listen(l, 5) < 0)
    die("listen");

  for (;;) {
    struct sockaddr_in peer;
    socklen_t len = sizeof peer;
    int s = accept(l, (struct sockaddr *)&peer, &len);
    if (s < 0)
      die("accept");

    char buf[1024];
    size_t total = 0;
    ssize_t n;
    while ((n = recv(s, buf, sizeof buf, 0)) > 0) {
      fwrite(buf, 1, n, stdout);
      fflush(stdout);
      total += n;
    }
    if (n == 0) {
      /* the client has finished: now answer */
      int len = snprintf(buf, sizeof buf, "%zu bytes read\n", total);
      n = send(s, buf, len, MSG_NOSIGNAL);
    }
    if (n < 0)
      perror("connection");
    close(s);
  }
}
