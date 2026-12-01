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
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Browser caches, proxy caches and CDN edge locations; how DNS-based mapping and anycast direct a client to a nearby edge, and the latency a nearby edge saves on hits and misses.
sources:
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

A content delivery network (CDN) is a system of geographically distributed servers that caches content from an origin server and delivers it to each client from a nearby location. It is the outermost of three layers of caching that place web content close to clients, after the browser cache and proxy caches, each layer farther from the user than the one before.

```mermaid
flowchart TD
    B[Browser cache] -->|miss| P[Proxy cache]
    P -->|miss| E[CDN edge location]
    E -->|miss| O[Origin server]

    style B fill:#e8f5e9
    style P fill:#e3f2fd
    style E fill:#e3f2fd
    style O fill:#f9d0d0
```

Each layer serves the requests it can satisfy from its cache and forwards only misses to the next layer.

## Browser cache

The cache closest to the user is in the browser itself. Browsers cache static content such as stylesheets, scripts, images, and some API responses, which reduces load time on repeat visits.

The server controls this with the `Cache-Control` header on its responses. `max-age=N` marks a response fresh for $N$ seconds, and until then the browser serves the file locally without contacting the server at all. After that it revalidates with a conditional request, and if the file is unchanged the server answers `304 Not Modified` with no body ([RFC 9111 §4.3](https://www.rfc-editor.org/rfc/rfc9111.html#section-4.3)).

## Proxy caches

A proxy server sits between a client application and the real server. It intercepts requests and checks whether it can fulfill them from its own cache, forwarding to the real server only on a miss. One proxy serves a pool of clients, so a file fetched for one user can be served from the proxy to everyone behind it. This forward proxy acts for the clients and sees `https` traffic only as an encrypted tunnel, so it cannot cache HTTPS responses unless it intercepts TLS. Freshness rules and the other limits of proxies are covered in [[systems/networks/5-application/HTTP#Caching and proxies|HTTP]].

## CDNs

A CDN applies the same caching at global scale and selects the serving location according to where the user is. Each region has edge locations, data centers that cache content from the origin server. An edge is a reverse proxy, acting for the origin: the site operator points its hostname at the CDN and installs a TLS certificate for that name there ([CloudFront docs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/CreatingCNAME.html)), so the edge terminates HTTPS and can cache what a forward proxy cannot. The origin sets the edge lifetime separately with `s-maxage`, which overrides `max-age` in shared caches ([RFC 9111 §5.2.2.10](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.10)); `Cache-Control: max-age=60, s-maxage=86400` lets edges keep a file for a day while browsers recheck it every minute.

### Reaching a nearby edge

With **DNS-based mapping**, the site's hostname is a CNAME for a name in the CDN's domain, so the last step of [[systems/networks/5-application/DNS#Resolution|resolution]] reaches the CDN's own name servers. These choose an edge cluster from measured latency, loss, load and cluster health, and answer with very short TTLs so that the choice can change quickly ([Nygren et al., 2010](https://groups.cs.umass.edu/wp-content/uploads/sites/3/2019/12/The-akamai-network-a-platform-for-high-performance-internet-applications.pdf)). The query comes from the recursive resolver, not the client ([RFC 7871 §1](https://www.rfc-editor.org/rfc/rfc7871.html#section-1)), so the CDN locates the resolver. For clients of public resolvers, Akamai measured a median client-to-resolver distance of 1,028 miles. The EDNS Client Subnet option lets the resolver pass on a truncated client prefix, and mapping on it about halved RTT and download time for those clients in the countries where Akamai expected the largest gain ([Chen et al., 2015](https://groups.cs.umass.edu/ramesh/wp-content/uploads/sites/3/2019/12/End-user-mapping-Next-generation-request-routing-for-content-delivery.pdf)).

With **anycast**, every edge location announces the same IP prefix, and interdomain routing (BGP) delivers each packet to the location its route selects, usually a nearby one, as for the [[systems/networks/5-application/DNS#Root name servers|DNS root servers]]. Routing distance is not latency: in Microsoft's Bing CDN, anycast sent roughly 20% of clients to a front end other than the best-performing one ([Calder et al., 2015](https://www.microsoft.com/en-us/research/?p=238021)).

### Latency saved

Suppose the origin is 150 ms of round-trip time (RTT) from the client and an edge is 10 ms away. A new HTTPS connection over TCP and TLS 1.3 needs one RTT for each handshake and one for the request, so the first byte arrives after three RTTs (ignoring DNS and transfer time). Fetched directly from the origin that takes 450 ms, and an edge hit takes 30 ms. An edge miss takes about $30 + 150 = 180$ ms, because the edge forwards the request over a connection to the origin that it already holds open (Nygren et al.). Hits also remove load from the origin.

## Related notes

- [[systems/networks/5-application/HTTP|HTTP]]
- [[systems/networks/5-application/DNS|DNS]]
- [[systems/networks/5-application/quic-http2-http3|QUIC, HTTP/2 and HTTP/3]]
- [[systems/networks/5-application/overview|application layer overview]]
