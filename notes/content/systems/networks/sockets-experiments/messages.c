/* Whole messages over a byte stream: four bytes of length, then the body. */
#include <arpa/inet.h>
#include <stdint.h>
#include <sys/socket.h>

/* 0 when buf holds n bytes, -1 on an error or an early end */
int recv_exactly(int s, void *buf, size_t n) {
  char *p = buf;
  while (n > 0) {
    ssize_t got = recv(s, p, n, 0);
    if (got <= 0)
      return -1;
    p += got;
    n -= got;
  }
  return 0;
}

/* 1: a message is in buf. 0: the sender has finished.
 * -1: an error, an end inside a message, or no room */
int recv_message(int s, void *buf, size_t room, size_t *len) {
  uint32_t n;
  ssize_t first = recv(s, &n, 1, 0);
  if (first <= 0)
    return first;
  if (recv_exactly(s, (char *)&n + 1, 3) < 0)
    return -1;
  *len = ntohl(n);
  if (*len > room || recv_exactly(s, buf, *len) < 0)
    return -1;
  return 1;
}
