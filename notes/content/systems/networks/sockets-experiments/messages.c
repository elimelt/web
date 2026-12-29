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

/* the length of the message now in buf, or -1 */
ssize_t recv_message(int s, void *buf, size_t room) {
  uint32_t n;
  if (recv_exactly(s, &n, sizeof n) < 0)
    return -1;
  n = ntohl(n);
  if (n > room || recv_exactly(s, buf, n) < 0)
    return -1;
  return n;
}
