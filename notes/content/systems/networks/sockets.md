---
title: Socket Reference
aliases:
  - networks/sockets
category: Networks
tags:
  - sockets
  - system-programming
  - c
date: 2024-01-11
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Reference for the BSD sockets API in C and Python, covering socket, bind, listen, accept, connect, send, recv and close, how TCP's byte stream appears to recv, and a minimal client and server.
sources:
  - title: "socket(2) - Linux manual page"
    url: https://man7.org/linux/man-pages/man2/socket.2.html
    type: docs
  - title: "listen(2) - Linux manual page"
    url: https://man7.org/linux/man-pages/man2/listen.2.html
    type: docs
  - title: "accept(2) - Linux manual page"
    url: https://man7.org/linux/man-pages/man2/accept.2.html
    type: docs
  - title: "recv(2) - Linux manual page"
    url: https://man7.org/linux/man-pages/man2/recv.2.html
    type: docs
  - title: "socket - Low-level networking interface (Python documentation)"
    url: https://docs.python.org/3/library/socket.html
    type: docs
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

The BSD sockets API is the system call interface through which a program creates communication endpoints, binds or connects them to network addresses, and sends and receives data over them. A socket is a file descriptor, so `close`, `read` and `write` also work on it. Each call below is given as its C prototype, following the [Linux man pages](https://man7.org/linux/man-pages/man2/socket.2.html), and its Python equivalent. The client and server at the end are adapted from [Computer Networks: A Systems Approach](https://book.systemsapproach.org/foundation/software.html). [[systems/networks/4-transport/TCP|TCP]] and [[systems/networks/4-transport/UDP|UDP]] describe the protocols beneath these calls.

The diagram shows the lifecycle these calls implement, with the server's passive open on the left and the client's active open on the right. The kernel completes the [[systems/networks/4-transport/TCP#Three-way handshake|three-way handshake]] against the listening socket and queues the finished connection; `connect` returns at that point, even if the server has not yet called `accept`.

```mermaid
flowchart TD
    subgraph Server [Server, passive open]
        S1[socket] --> S2[bind]
        S2 --> S3[listen]
        S3 --> S4[accept, blocks until a connection is queued]
        S4 --> S5[recv / send on the new socket]
        S5 --> S6[close the connection socket]
        S6 --> S4
    end

    subgraph Client [Client, active open]
        C1[socket] --> C2[connect]
        C2 --> C3[send / recv]
        C3 --> C4[close]
    end

    C2 -.->|TCP handshake, completed by the kernel| S3

    style S3 fill:#e3f2fd
    style C2 fill:#e3f2fd
```

## Creating a Socket

```c
#include <sys/types.h>
#include <sys/socket.h>


/**
 * @brief Creates a socket.
 *
 * @param domain specifies the protocol family to use.
 *   ex: AF_INET, AF_INET6, AF_UNIX, etc.
 * @param type The type of the socket.
 *   ex: SOCK_STREAM, SOCK_DGRAM, SOCK_RAW, etc.
 * @param protocol The protocol of the socket, or 0 for the default
 *   protocol of the domain and type (TCP for AF_INET + SOCK_STREAM,
 *   UDP for AF_INET + SOCK_DGRAM).
 *
 * @return The file descriptor of the socket, or -1 on failure
 *   (with errno set).
*/
int socket(int domain, int type, int protocol);
```

```python
import socket
#TCP-socket
sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
#UDP-socket
sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
```

## Server Side

### Binding a Socket

```c
#include <sys/types.h>
#include <sys/socket.h>

/**
 *
 * @brief Assigns the address specified by @p address to the socket
 *   @p socket.
 *
 * @param socket The socket fd to bind.
 * @param address The sockaddr struct containing the address and
 *   port to bind to. Usually retrieved from a call to getaddrinfo().
 * @param addr_len The length of the sockaddr struct.
 *
 * @return 0 on success, -1 on failure.
*/
int bind(int socket, const struct sockaddr *address, socklen_t addr_len);
```

```python
#...
port = 5432

#Allow-rebinding-while-old-connections-are-in-TIME_WAIT
serversock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

#Bind-the-socket-to-all-local-interfaces
serversock.bind(('', port))
```

In Python the empty host string means `INADDR_ANY`, every local interface. Binding to `socket.gethostname()` instead binds only the one address the host name resolves to, which on many Linux systems is a loopback address that remote clients cannot reach. On Linux, ports below 1024 require privilege (`CAP_NET_BIND_SERVICE`), so an unprivileged server cannot bind port 80.

A server that is restarted after closing connections itself finds the old connections in [[systems/networks/4-transport/TCP#TIME_WAIT|TIME_WAIT]] on the same port, and `bind` fails with `EADDRINUSE` unless `SO_REUSEADDR` was set beforehand.

### Listening on a Socket

```c
#include <sys/types.h>
#include <sys/socket.h>

/**
 * @brief Marks the socket @p socket as a passive socket, that is,
 *   as a socket that will be used to accept incoming connection
 *   requests using accept().
 *
 * @param socket The socket to listen on.
 * @param backlog On Linux, the maximum length of the queue of
 *   connections that have completed the handshake and are waiting
 *   for accept(). Silently capped at net.core.somaxconn (4096 by
 *   default since Linux 5.4).
 *
 * @return 0 on success, -1 on failure.
*/
int listen(int socket, int backlog);
```

```python
#...

backlog = 5

#Listen-for-connections
serversock.listen(backlog)
```

### Accepting a Connection

```c
#include <sys/types.h>
#include <sys/socket.h>

/**
 * @brief Takes the first queued connection on the listening socket
 *   @p socket and returns a new socket for it.
 *
 * @param socket The listening socket.
 * @param address A pointer to a sockaddr struct that will be
 *   filled with the address of the peer socket, or NULL.
 * @param addr_len A value-result argument: set it to the size of
 *   the struct at @p address before the call; on return it holds
 *   the actual size of the peer address.
 *
 * @return The file descriptor of the new socket, or -1 on failure.
*/
int accept(int socket, struct sockaddr *address, socklen_t *addr_len);
```

```python
#...

#Accept-a-connection
clientsock, addr = serversock.accept()
```

The listening socket is unchanged by `accept` and keeps accepting further connections. All data for this client goes through the returned socket.

## Client Side

### Connecting to a Server

```c
#include <sys/types.h>
#include <sys/socket.h>

/**
 * @brief Connects the socket @p socket to the address specified
 *   by @p address.
 *
 * @param socket The socket to connect.
 * @param address The sockaddr struct containing the address and
 *   port to connect to. Usually retrieved from a call to getaddrinfo().
 * @param addr_len The length of the sockaddr struct.
 *
 * @return 0 on success, -1 on failure.
*/
int connect(int socket, const struct sockaddr *address, socklen_t addr_len);
```

```python
import socket

port = 80

#create-a-socket
clientsock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)

#connect-to-a-server (host name, not a URL)
clientsock.connect(('elimelt.com', port))
```

The client does not call `bind`; the kernel assigns it an unused ephemeral port during `connect`.

## Sending and Receiving Data

```c
#include <sys/types.h>
#include <sys/socket.h>

/**
 * @brief Sends up to @p len bytes from @p buf on the socket @p socket.
 *
 * @param socket The socket to send data on.
 * @param buf The buffer containing the data to send.
 * @param len The length of the data to send.
 * @param flags Flags to modify the behavior of the send.
 *
 * @return The number of bytes sent, which can be less than @p len,
 *   or -1 on failure.
*/
ssize_t send(int socket, const void *buf, size_t len, int flags);

/**
 * @brief Receives up to @p len bytes from the socket @p socket into
 *   @p buf.
 *
 * @param socket The socket to receive data on.
 * @param buf The buffer to store the received data in.
 * @param len The length of the buffer.
 * @param flags Flags to modify the behavior of the receive.
 *
 * @return The number of bytes received, 0 if the peer has closed
 *   its end of a stream socket, or -1 on failure.
*/
ssize_t recv(int socket, void *buf, size_t len, int flags);
```

```python
#...

#Send-all-the-data (bytes, not str)
clientsock.sendall(b'Hello, world!')

#Receive-up-to-1024-bytes; b'' means the peer closed
data = clientsock.recv(1024)
```

A TCP socket carries a byte stream, so the boundaries between `send` calls are not preserved. If the client sends `hello\n` and then `world\n`, 6 bytes each, the server's `recv(1024)` may return all 12 bytes at once, or `hel` followed by the remaining 9 bytes in a second call. A receiver therefore loops until it has a complete message by its own framing (a newline, a length prefix) and treats a return of 0 as end of file. On the sending side, `send` returns the number of bytes it queued, which can be fewer than requested on a non-blocking socket or after a signal; Python's `sendall` retries until every byte is sent. [[systems/networks/4-transport/UDP|UDP]] sockets keep datagram boundaries instead: each `recv` returns one datagram.

## Closing a Socket

```c
#include <unistd.h>

/**
 * @brief Closes the socket @p socket.
 *
 * @param socket The socket to close.
 *
 * @return 0 on success, -1 on failure.
*/
int close(int socket);
```

```python
#...

#Close-the-socket
clientsock.close()
```

`close` releases the descriptor and, for TCP, starts the [[systems/networks/4-transport/TCP#Connection release|connection release]]. To send end of file while still reading the peer's reply, call `shutdown(socket, SHUT_WR)` first.

## Simple Client

The client reads lines from standard input and sends each to port 5432 on the named host.

```c
// adapted from book.systemsapproach.org

#include <stdio.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netdb.h>
#include <stdlib.h>
#include <unistd.h>
#include <string.h>

#define SERVER_PORT "5432"
#define MAX_LINE 256

int
main(int argc, char * argv[])
{
  struct addrinfo hints, *res;
  char buf[MAX_LINE];
  int s, err;

  if (argc != 2) {
    fprintf(stderr, "usage: simplex-talk host\n");
    exit(1);
  }

  /* translate host name into peer's IPv4 address */
  memset(&hints, 0, sizeof(hints));
  hints.ai_family = AF_INET;
  hints.ai_socktype = SOCK_STREAM;
  if ((err = getaddrinfo(argv[1], SERVER_PORT, &hints, &res)) != 0) {
    fprintf(stderr, "simplex-talk: %s: %s\n", argv[1], gai_strerror(err));
    exit(1);
  }

  /* active open */
  if ((s = socket(res->ai_family, res->ai_socktype, res->ai_protocol)) < 0) {
    perror("simplex-talk: socket");
    exit(1);
  }
  if (connect(s, res->ai_addr, res->ai_addrlen) < 0) {
    perror("simplex-talk: connect");
    close(s);
    exit(1);
  }
  freeaddrinfo(res);

  /* main loop: get and send lines of text */
  while (fgets(buf, sizeof(buf), stdin)) {
    if (send(s, buf, strlen(buf), 0) < 0) {
      perror("simplex-talk: send");
      break;
    }
  }
  close(s);
  return 0;
}
```

```python
import socket
import sys

s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.connect((sys.argv[1], 5432))

while True:
    line = sys.stdin.readline()
    if not line:
        break
    s.sendall(line.encode())
s.close()
```

## Simple Server

The server accepts one connection at a time and copies whatever it receives to standard output until the client closes.

```c
// adapted from book.systemsapproach.org
#include <stdio.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <stdlib.h>
#include <unistd.h>
#include <string.h>

#define SERVER_PORT  5432
#define MAX_PENDING  5
#define MAX_LINE     256

int
main()
{
  struct sockaddr_in sin, peer;
  char buf[MAX_LINE];
  ssize_t buf_len;
  socklen_t addr_len;
  int s, new_s;

  /* build address data structure */
  memset(&sin, 0, sizeof(sin));
  sin.sin_family = AF_INET;
  sin.sin_addr.s_addr = htonl(INADDR_ANY);
  sin.sin_port = htons(SERVER_PORT);

  /* setup passive open */
  if ((s = socket(AF_INET, SOCK_STREAM, 0)) < 0) {
    perror("simplex-talk: socket");
    exit(1);
  }
  if (bind(s, (struct sockaddr *)&sin, sizeof(sin)) < 0) {
    perror("simplex-talk: bind");
    exit(1);
  }
  if (listen(s, MAX_PENDING) < 0) {
    perror("simplex-talk: listen");
    exit(1);
  }

  /* wait for connection, then receive and print text */
  while (1) {
    addr_len = sizeof(peer);
    if ((new_s = accept(s, (struct sockaddr *)&peer, &addr_len)) < 0) {
      perror("simplex-talk: accept");
      exit(1);
    }
    while ((buf_len = recv(new_s, buf, sizeof(buf), 0)) > 0)
      fwrite(buf, 1, buf_len, stdout);
    fflush(stdout);
    close(new_s);
  }
}
```

```python
import socket

s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.bind(('', 5432))
s.listen(5)

while True:
    clientsock, addr = s.accept()
    while True:
        data = clientsock.recv(1024)
        if not data:
            break
        print(data.decode(), end='')
    clientsock.close()
```

> [!note]- Changes from the book's version
> The book's server passes `accept` an uninitialized `addr_len`, loops forever if `recv` returns -1, and prints each buffer with `fputs`, which reads past the received bytes whenever a `recv` does not end on the client's terminating NUL byte. The server above initializes `addr_len`, stops on 0 or -1, and writes exactly `buf_len` bytes with `fwrite`, so the client no longer sends the NUL. The client resolves the host with `getaddrinfo` instead of the obsolete `gethostbyname`, checks `send`, and closes its socket. The four programs were compiled and run against each other over loopback on a Linux 6.18 VM (gcc, Python 3).

## Related notes

- [[systems/networks/4-transport/TCP|TCP]]
- [[systems/networks/4-transport/UDP|UDP]]
- [[systems/networks/reference|networks reference]]
- [[systems/networks/3-network/DHCP|Dynamic Host Configuration Protocol (DHCP)]]
