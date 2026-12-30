/* The declarations the page prints. Compiling this file next to the system's
 * headers fails if one of them differs. */
#define _POSIX_C_SOURCE 200809L
#include <netdb.h>
#include <sys/socket.h>
#include <unistd.h>

int getaddrinfo(const char *host, const char *port,
                const struct addrinfo *hints,
                struct addrinfo **list);
int socket(int family, int type, int protocol);
int bind(int s, const struct sockaddr *addr, socklen_t len);
int setsockopt(int s, int level, int option,
               const void *value, socklen_t len);
int listen(int s, int backlog);
int accept(int s, struct sockaddr *peer, socklen_t *len);
int connect(int s, const struct sockaddr *addr, socklen_t len);
ssize_t send(int s, const void *buf, size_t len, int flags);
ssize_t recv(int s, void *buf, size_t len, int flags);
ssize_t sendto(int s, const void *buf, size_t len, int flags,
               const struct sockaddr *to, socklen_t tolen);
ssize_t recvfrom(int s, void *buf, size_t len, int flags,
                 struct sockaddr *from, socklen_t *fromlen);
int shutdown(int s, int how);
int close(int fd);
