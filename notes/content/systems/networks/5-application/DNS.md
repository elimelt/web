---
title: Domain Name System (DNS)
aliases:
  - networks/5-application/DNS
category: Networks
tags:
  - dns
  - name-resolution
  - distributed-database
  - top-level-domain
  - name-server
  - ttl
date: 2024-03-07
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How DNS maps names to IP addresses through a hierarchy of zones and name servers, with iterative and recursive resolution, caching at every level, anycast root servers and a protocol that runs mainly over UDP.
sources:
  - title: "RFC 1034: Domain Names - Concepts and Facilities"
    url: https://datatracker.ietf.org/doc/html/rfc1034
    type: spec
  - title: "RFC 1035: Domain Names - Implementation and Specification"
    url: https://datatracker.ietf.org/doc/html/rfc1035
    type: spec
  - title: "RFC 7766: DNS Transport over TCP - Implementation Requirements"
    url: https://datatracker.ietf.org/doc/html/rfc7766
    type: spec
  - title: "Root Servers"
    url: https://root-servers.org/
    type: docs
  - title: "CSE 461: Computer Networks, University of Washington"
    url: https://courses.cs.washington.edu/courses/cse461/
    type: lecture
  - title: "Computer Networks: A Systems Approach"
    url: https://book.systemsapproach.org/
    type: textbook
---

The Domain Name System (DNS) is a distributed, hierarchical database that maps names, the human-readable identifiers of resources, to machine-readable IP addresses and other data. That mapping is called resolution, or lookup. The namespace is a tree of labels whose subtrees are administered separately, and the name servers form a matching hierarchy.

DNS ([RFC 1034](https://datatracker.ietf.org/doc/html/rfc1034)) replaced `hosts.txt`, a file that machines fetched from a centralized server and resolved names against locally. Every name change meant redistributing the file to every machine on the network, which became impractical as the internet grew ([[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]).

## The DNS hierarchy

A name is a sequence of labels read from right to left, from the root of the tree down to a node.

- The root has an empty label, so a fully qualified name such as `cs.washington.edu.` ends with a dot.
- The label just below the root is the top-level domain (TLD), such as `edu` or `com`, each managed by a registry.

### Zones

A zone is a contiguous portion of the global namespace under one administrator. EDUCAUSE manages the `.edu` TLD, UW runs `washington.edu`, and the Allen School runs `cs.washington.edu`. Each zone has one or more authoritative name servers that hold its records.

A parent zone delegates authority with NS records that name the child zone's servers. The `washington.edu` zone delegates `cs.washington.edu` to the Allen School's servers this way.

### Resource records

A zone's data is a set of resource records. Each has an owner name, a time to live (TTL) in seconds, a class (in practice `IN`), a type and type-specific data. Common types are `A` and `AAAA` (IPv4 and IPv6 addresses), `NS` (a name server for a zone), `CNAME` (an alias), `MX` (a mail server) and `PTR` (address to name, for reverse lookups). In the zone-file format of [RFC 1035](https://datatracker.ietf.org/doc/html/rfc1035), with documentation addresses, a small zone reads:

```text
example.com.      86400  IN  NS     ns1.example.com.
ns1.example.com.  86400  IN  A      192.0.2.53
example.com.       3600  IN  A      192.0.2.10
example.com.       3600  IN  MX     10 mail.example.com.
www.example.com.   3600  IN  CNAME  example.com.
```

## Resolution

A client sends its query to a DNS resolver, which starts at a root name server. Each server answers with a referral to the servers of the next zone down, until a server authoritative for the name returns the record.

### Iterative vs. recursive queries

In a recursive query, the resolver asks a server for the final answer, and that server performs the remaining steps. In an iterative query, each server returns only the next server to ask.

Recursive service relieves the client of the work of resolution, and the server can build one cache shared across its whole pool of clients. RFC 1034 requires every name server to support iterative queries and makes recursion optional. Root and TLD servers answer only iteratively, which keeps them simple. Local resolvers typically offer recursion to their clients, so a typical lookup uses both modes. The client asks its resolver recursively, and the resolver walks the hierarchy iteratively:

```mermaid
sequenceDiagram
    participant C as Client
    participant L as Local resolver
    participant Root as Root server
    participant TLD as .edu server
    participant UW as washington.edu server
    participant CS as cs.washington.edu server

    Note over C,L: Recursive query, resolver does the walking
    C->>L: resolve cs.washington.edu
    Note over L,CS: Iterative queries, each referral names the next server
    L->>Root: cs.washington.edu?
    Root-->>L: ask the .edu servers
    L->>TLD: cs.washington.edu?
    TLD-->>L: ask the washington.edu servers
    L->>UW: cs.washington.edu?
    UW-->>L: ask the cs.washington.edu servers
    L->>CS: cs.washington.edu?
    CS-->>L: IP address
    L-->>C: IP address
    Note over L: Every referral and answer is cached for its TTL
```

### Caching

Resolution lies on the critical path of nearly every connection, and resolvers reduce its latency mainly by caching. They keep query results, including the referrals from iterative resolution, for the duration of each record's TTL.

Records near the root change rarely and carry long TTLs. Every TLD delegation in the root zone has a TTL of 172,800 seconds, two days ([RSSAC003](https://itp.cdn.icann.org/en/files/root-server-system-advisory-committee-rssac-publications/rssac-003-root-zone-ttls-21aug15-en.pdf)). After one `.edu` lookup, a resolver sends `.edu` queries straight to the `.edu` servers for up to two days. Caching of this kind keeps the load on the root servers far below the total volume of lookups.

### Local nameservers

The local nameserver is the first server a client queries. It is usually run by the ISP, though it can run on the host itself or at an access point. Public resolvers such as Google's 8.8.8.8 are an alternative. Clients typically learn their local nameserver via DHCP.

### Root name servers

The root is served by 13 named servers, `a.root-servers.net` through `m.root-servers.net`, operated by 12 independent organizations. Each name designates many server instances, 2,046 in total as of November 2026 ([root-servers.org](https://root-servers.org/)). They are reached by IP anycast. The same IP address is advertised from many locations, and routing delivers the query to a nearby one.

The number 13 comes from the original 512-byte limit on DNS messages over UDP. The response listing every root server had to fit in one message ([RSSAC FAQ](https://www.icann.org/groups/rssac/faq)).

## Protocol

DNS runs mainly over [[systems/networks/4-transport/UDP|UDP]] on port 53. The client retransmits on timeout, and a 16-bit ID field links each response to its query. A response too large for UDP is truncated with the TC flag set, and the client retries over TCP on port 53. [RFC 7766](https://datatracker.ietf.org/doc/html/rfc7766) requires implementations to support both transports.

Servers are replicated for load and availability, so a query can return several records, from which the client picks one.

Plain DNS has no authentication, so responses can be spoofed. An off-path attacker who guesses the 16-bit ID can inject a forged answer. Resolvers therefore also randomize the UDP source port ([RFC 5452](https://datatracker.ietf.org/doc/html/rfc5452)). DNSSEC adds signatures that let a resolver verify answers, but its adoption is limited and it does not encrypt queries. DNS over TLS and DNS over HTTPS encrypt the hop from client to resolver.

## Related notes

- [[systems/networks/5-application/HTTP|HTTP]]
- [[systems/networks/5-application/CDNs|content delivery networks]]
- [[systems/networks/3-network/global-internet|the global Internet]]
- [[systems/research/networking/development-of-the-dns|Development of the Domain Name System]]
