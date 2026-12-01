---
title: Hypertext Transfer Protocol (HTTP)
aliases:
  - networks/5-application/HTTP
category: Networks
tags:
  - http
  - application-layer
  - tcp
  - rtt
  - web performance
  - caching
  - page-load-time
date: 2024-03-04
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The steps of fetching a web page over HTTP, the methods and status codes, the factors that determine page load time, and how caching and proxies reduce it.
sources:
  - title: "RFC 9110: HTTP Semantics"
    url: https://datatracker.ietf.org/doc/html/rfc9110
    type: spec
  - title: "RFC 9111: HTTP Caching"
    url: https://datatracker.ietf.org/doc/html/rfc9111
    type: spec
  - title: "RFC 9112: HTTP/1.1"
    url: https://datatracker.ietf.org/doc/html/rfc9112
    type: spec
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

The Hypertext Transfer Protocol (HTTP) is the request-response protocol of the web. A web page is a set of related HTTP transactions, each a request and a response. HTTP/1.1 and HTTP/2 run over TCP, on port 80 for `http` URLs and port 443 for `https` URLs, where TLS encrypts the connection; HTTP/3 runs over QUIC. Protocol semantics, methods, and status codes are specified in [RFC 9110](https://datatracker.ietf.org/doc/html/rfc9110).

Much of HTTP's evolution has aimed to reduce [page load time](#page-load-time).

## Fetching a web page

URLs name the resource to fetch; the port defaults to the scheme's:

```text
scheme://host:port/path?query
```

1. Resolve the host to an IP address using [[systems/networks/5-application/DNS|DNS]]
2. Establish a [[systems/networks/4-transport/TCP|TCP]] connection to the server, then for `https` a TLS session (one more RTT with TLS 1.3)
3. Send an HTTP request for the page
4. Await the HTTP response
5. Fetch embedded resources, execute scripts, and render the page
6. Close the TCP connection, or keep it open for later requests

```mermaid
sequenceDiagram
    participant B as Browser
    participant D as DNS resolver
    participant S as Web server

    B->>D: resolve host name
    D-->>B: IP address
    Note over B,S: TCP handshake, one RTT before any data
    B->>S: SYN
    S-->>B: SYN ACK
    B->>S: ACK, then HTTP GET /path
    S-->>B: HTTP response (page)
    Note over B: Parse page, fetch embedded resources, render
```

Static pages are pre-built and served as-is. Dynamic pages are built on the server per request, or shipped as code, usually JavaScript, that runs in the client.

## Methods

A method is **safe** if it is read-only, and **idempotent** if repeating a request has the same effect as sending it once. A client may resend an idempotent request automatically after a connection failure ([RFC 9110 §9.2](https://datatracker.ietf.org/doc/html/rfc9110#section-9.2)); repeating a POST could place an order twice.

| Method | Description | Safe | Idempotent |
| --- | --- | --- | --- |
| GET | Read the resource | Yes | Yes |
| HEAD | GET without the response body | Yes | Yes |
| POST | Process the request body, such as a form | No | No |
| PUT | Replace the resource | No | Yes |
| DELETE | Remove the resource | No | Yes |
| PATCH | Modify part of the resource ([RFC 5789](https://datatracker.ietf.org/doc/html/rfc5789)) | No | No |
| CONNECT | Tunnel to the server through a proxy | No | No |
| OPTIONS | Query options for the resource | Yes | Yes |
| TRACE | Echo the request back | Yes | Yes |

## Status codes

| Code | Description | Example |
| --- | --- | --- |
| 1xx | Informational | 100 Continue, client may send the request body |
| 2xx | Success | 201 Created, resource created from posted data |
| 3xx | Redirection | 304 Not Modified, client should use its cached version |
| 4xx | Client error | 404 Not Found |
| 5xx | Server error | 503 Service Unavailable, server overloaded |

## Performance

### Page load time

Page load time (PLT) is the time from the request to the full page being displayed in the browser. It depends on the page's content, the network RTT and bandwidth, and how efficiently HTTP and TCP are used.

### Connections and round trips

HTTP/1.0 used a new TCP connection for each request ([RFC 1945 §1.3](https://datatracker.ietf.org/doc/html/rfc1945#section-1.3)). Each object then costs two RTTs, one for the handshake and one for the request. For a page of one HTML file and 10 images on one server, with a 50 ms RTT and ignoring DNS, TLS, transmission time and slow start:

- Sequential, one connection per object: $11 \times 2 = 22$ RTTs, or 1.1 s.
- Up to 6 parallel connections, one per object: 2 RTTs for the HTML, then two waves of images (6, then 4) at 2 RTTs each, for 6 RTTs, or 300 ms.
- One persistent connection, one request at a time: $1 + 11 = 12$ RTTs, or 600 ms.
- One persistent connection with all image requests in flight at once (pipelining or HTTP/2 multiplexing): $1 + 1 + 1 = 3$ RTTs, or 150 ms.

Browsers first opened parallel connections. Under load, parallel connections amplify network bursts and loss. HTTP/1.1 made persistent connections the default ([RFC 9112 §9.3](https://datatracker.ietf.org/doc/html/rfc9112#section-9.3)). This raises the question of how long to keep an idle connection open, and without pipelining, which browsers never enabled widely, one persistent connection is slower than several parallel ones.

> [!tip] Where this leads
> HTTP/2 multiplexes requests over one connection, which exposes head-of-line blocking at the TCP layer, and QUIC and HTTP/3 remove that blocking. [[systems/networks/5-application/quic-http2-http3|QUIC, HTTP/2, and HTTP/3]] treats that evolution.

### Other ways to cut PLT

- Shrink the content, by minifying and compressing
- Cut round trips, with DNS prefetching and caching
- Move content closer to the client, with proxies, CDNs and edge caching

## Caching and proxies

Users revisit pages, so many fetches can be answered from a stored copy. [RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111) defines when a cache may reuse one.

- **Explicit freshness.** `Cache-Control: max-age=N` marks the response fresh for $N$ seconds. The older `Expires` header gives an absolute date and is ignored when `max-age` is present.
- **Heuristic freshness.** Without either, a cache may estimate a lifetime, typically 10% of the time since `Last-Modified`, so a page last changed 10 days ago stays fresh for one day.
- **Revalidation.** A stale copy is checked with a conditional request, `If-None-Match` with the stored `ETag` or `If-Modified-Since` with the stored `Last-Modified`. A 304 Not Modified confirms it without resending the body.

A proxy caches on behalf of a pool of clients and serves a fresh copy directly if it holds one. Otherwise it fetches or revalidates the resource from the server, stores the response if its headers allow, and returns it.

An intermediary also helps with load balancing, security, and privacy, and moves cached data closer to clients. The benefits are limited by `https` traffic, which a forward proxy sees only as an encrypted CONNECT tunnel, by personalized responses marked `private` or `no-store`, and by the long tail of resources that are rarely requested twice. [[systems/networks/5-application/CDNs|Content delivery networks]] apply the same caching at global scale.

## Related notes

- [[systems/networks/5-application/DNS|DNS]]
- [[systems/networks/5-application/CDNs|content delivery networks]]
- [[systems/networks/5-application/overview|application layer overview]]
- [[systems/networks/4-transport/TCP|TCP]]
