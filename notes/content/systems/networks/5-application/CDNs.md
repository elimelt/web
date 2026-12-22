---
title: Content Delivery Networks (CDNs)
aliases:
  - networks/5-application/CDNs
category: Networks
tags:
  - content-delivery-networks
  - application-layer
  - http
  - web-caching
  - proxy-servers
  - edge-locations
  - dns
  - name-resolution
date: 2024-03-07
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The browser, proxy and CDN layers of web caching, how DNS-based mapping and anycast send a client to a nearby edge, and the latency a nearby edge saves on hits and misses.
sources:
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

A client 150 ms of round-trip time from an origin server waits 450 ms for the first byte of a new HTTPS fetch, and 30 ms from a server 10 ms away ([[#Latency saved]]). A content delivery network (CDN) places servers close to clients for that reason. Its geographically distributed servers cache content from the origin, so that each client can be served from a nearby location.

A request reaches a CDN only after it has missed in the browser's cache and, where there is one, a proxy cache. Each layer is farther from the user than the one before, answers what it can from its cache and forwards only misses to the next.

```mermaid
flowchart TD
    B[Browser cache] -->|miss| P[Proxy cache]
    P -->|miss| E[CDN edge location]
    E -->|miss| O[Origin server]

```

## Browser cache

The cache closest to the user is in the browser itself. Browsers cache static content such as stylesheets, scripts, images and some API responses, and a repeat visit loads faster as a result.

The server controls this cache with the `Cache-Control` header on its responses. `max-age=N` marks a response fresh for $N$ seconds. Until then the browser serves the file locally without contacting the server at all. After that it revalidates with a conditional request. If the file is unchanged, the server answers `304 Not Modified` with no body ([RFC 9111 §4.3](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.3)).

## Proxy caches

A proxy server sits between a client application and the real server. It intercepts each request, answers it from its own cache if it can, and forwards it to the real server only on a miss. One proxy serves a pool of clients, so a file fetched for one user can be served to everyone behind the proxy.

Such a forward proxy acts for the clients. It sees `https` traffic only as an encrypted tunnel and cannot cache HTTPS responses unless it intercepts TLS. The freshness rules and the other limits of proxies are in [[systems/networks/5-application/HTTP#Caching and proxies|HTTP]].

## CDNs

A CDN applies the same caching at global scale and picks the serving location by where the user is. Each region has edge locations, data centers that cache content from the origin server.

An edge is a reverse proxy, acting for the origin. The site operator points its hostname at the CDN and installs a TLS certificate for that name there ([CloudFront docs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/CreatingCNAME.html)). The edge then terminates HTTPS and can cache what a forward proxy cannot.

The origin sets the edge lifetime separately with `s-maxage`, which overrides `max-age` in shared caches ([RFC 9111 §5.2.2.10](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.10)). With `Cache-Control: max-age=60, s-maxage=86400`, edges keep a file for a day while browsers recheck it every minute.

### Reaching a nearby edge

With **DNS-based mapping**, the site's hostname is a CNAME for a name in the CDN's domain. The last step of [[systems/networks/5-application/DNS#Resolution|resolution]] then reaches the CDN's own name servers. They choose an edge cluster from measured latency, loss, load and cluster health. Their answers carry very short TTLs, so the choice can change quickly ([Nygren et al., 2010](https://groups.cs.umass.edu/wp-content/uploads/sites/3/2019/12/The-akamai-network-a-platform-for-high-performance-internet-applications.pdf)).

The query comes from the recursive resolver, not the client ([RFC 7871 §1](https://www.rfc-editor.org/rfc/rfc7871.html#section-1)), so the CDN locates the resolver. For clients of public resolvers, Akamai measured a median client-to-resolver distance of 1,028 miles. The EDNS Client Subnet option lets the resolver pass on a truncated client prefix. Mapping on that prefix about halved RTT and download time for those clients, in the countries where Akamai expected the largest gain ([Chen et al., 2015](https://groups.cs.umass.edu/ramesh/wp-content/uploads/sites/3/2019/12/End-user-mapping-Next-generation-request-routing-for-content-delivery.pdf)).

With **anycast**, every edge location announces the same IP prefix. Interdomain routing (BGP) delivers each packet to the location its route selects, usually a nearby one, as for the [[systems/networks/5-application/DNS#Root name servers|DNS root servers]]. The route BGP selects need not be the one with the lowest latency. In Microsoft's Bing CDN, anycast sent roughly 20% of clients to a front end other than the best-performing one ([Calder et al., 2015](https://www.microsoft.com/en-us/research/?p=238021)).

### Latency saved

Suppose the origin is 150 ms of round-trip time (RTT) from the client and an edge is 10 ms away. A new HTTPS connection over TCP and TLS 1.3 needs one RTT for each handshake and one for the request. The first byte therefore arrives after three RTTs, ignoring DNS and transfer time. That is 450 ms from the origin and 30 ms for an edge hit.

An edge miss takes about $30 + 150 = 180$ ms. The edge forwards the request over a connection to the origin that it already holds open (Nygren et al.). Hits also remove load from the origin.

## Related notes

- [[systems/networks/5-application/HTTP|HTTP]]
- [[systems/networks/5-application/DNS|DNS]]
- [[systems/networks/5-application/quic-http2-http3|QUIC, HTTP/2 and HTTP/3]]
- [[systems/networks/5-application/overview|application layer overview]]
