---
title: Development of the Domain Name System
aliases:
  - systems-research/development-of-the-dns
  - systems/research/development-of-the-dns
category: Systems Research
tags:
  - dns
  - domain-name-system
  - networking
  - systems
  - paper-notes
date: 2025-01-19
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Review notes on the 1988 DNS retrospective by Mockapetris and Dunlap, covering the requirements, name servers and resolvers, zones, caching and negative caching, measured performance, and the authors' lessons.
sources:
  - title: Development of the Domain Name System (SIGCOMM 1988)
    url: https://www.cs.princeton.edu/courses/archive/fall08/cos561/papers/mockapetris88.pdf
    type: paper
  - title: Development of the Domain Name System (ACM DOI)
    url: https://doi.org/10.1145/52324.52338
    type: paper
---

[Development of the Domain Name System](https://www.cs.princeton.edu/courses/archive/fall08/cos561/papers/mockapetris88.pdf) (Mockapetris and Dunlap, SIGCOMM 1988) is a retrospective on the design of DNS, a distributed, hierarchical database that maps domain names to typed resource records and that replaced the centrally maintained `HOSTS.TXT` file. It covers the requirements, the architecture, the mechanisms for distributing and caching data, and what five years of deployment showed.

## Citation

- Paul V. Mockapetris and Kevin J. Dunlap, [Development of the Domain Name System](https://www.cs.princeton.edu/courses/archive/fall08/cos561/papers/mockapetris88.pdf), SIGCOMM 1988, [doi:10.1145/52324.52338](https://doi.org/10.1145/52324.52338).

## Problem

The original solution for naming was a single shared file, `HOSTS.TXT`, containing every hostname and its IP address. This was adequate while the number of hosts was proportional to the number of timesharing systems. Once the internet consisted of many networks, each with many hosts, a centrally maintained file could not accommodate the size or the rate of change of the host list. Naming required a distributed database.

## Design requirements

The paper states five base assumptions. DNS should:

- provide at least all of the information in `HOSTS.TXT`;
- allow the database to be maintained in a distributed manner;
- have no obvious size limits on names, name components, or data associated with a name;
- interoperate across the DARPA Internet and as many other environments as possible;
- provide tolerable performance.

A new system was worth its cost only if its services were extensible, so DNS also had to be independent of network topology, able to encapsulate other name spaces, and free of any single required OS, architecture, or organizational style.

## Mechanism

### Architecture

DNS has two main components. The name server holds name-to-data mappings and answers queries from them. The resolver is the interface client programs use; it finds a name server that holds the requested data. The boundary is deliberately loose: an organization can run one central resolver, so its hosts share one cache and PCs need not run a full resolver.

### Name space

Domains form a variable-depth tree whose root has the zero-length label. Labels are limited to 63 octets and names to about 256 ([RFC 1035](https://datatracker.ietf.org/doc/html/rfc1035) fixes 255), and comparisons are case-insensitive. The paper suggests that a local domain mirror the structure of the organization that controls it.

### Data attached to names

DNS attaches data to names as typed resource records (RRs). Each RR carries a type, a class, a TTL, and application data. Type represents an abstract resource such as a host address or a mailbox; class divides the database orthogonally by protocol family (in 1988: Internet, CHAOS, and Hesiod).

Reviewers of the 1983 draft asked for the 8-bit type and class fields to be widened to 16 bits or more for new definitions. In the first five years, two types were adopted, two were dropped, and two classes were allocated. The obstacle was adoption: a new type is useless until its semantics are agreed and applications use it, and MX, for mail routing, required changes to every mail server.

A name server may add records it expects the client to request next, provided the response still fits in one datagram (additional section processing). When a root server returns the name of a host, such as a name server for a delegated domain, it includes that host's address. The authors report that this halved query traffic.

### Zones

A zone is a complete description of a contiguous section of the name space plus pointers to other zones. A zone can be a single node or the whole tree, but is typically a subtree. An organization obtains a zone by persuading the parent to insert RRs marking a zone boundary; the paper's example is `ISI.EDU`, created when the owner of `EDU` agreed to mark one.

For redundancy a zone is served by several name servers. It is maintained as a master file on a master server, and secondaries run a refresh algorithm that queries the serial number of the zone on the master and copies the zone only if the number has increased. Zone transfers use TCP; ordinary queries use datagrams. A name server can host any number of zones, contiguous or not, and marks answers from its own zone data (as opposed to its cache) as authoritative.

### Caching

Every RR has a TTL in seconds, the maximum time a cache may keep it. Zero means no caching. The zone administrator sets TTLs; the recommended value for host names was two days. The intent is that cached answers be as good as authoritative ones, although every component prefers authoritative data when both are available locally.

A negative response says that a name does not exist, or that it exists but has no data of the requested type. Caching these was added as an optional feature after deployment; see [Evidence](#evidence).

### Lookups and root servers

A resolver starts from the closest ancestor of the target name whose servers it already knows, and is configured with hints pointing at the root servers and its local domain. One that can reach any root server can reach the whole name space; one partitioned from the Internet can still resolve local names. In 1988 the root and the other top-level domains run by SRI-NIC were served by seven redundant name servers spread across the major backbone networks.

With today's delegation, an empty-cache resolver looking up `www.cs.washington.edu` asks a root server (referral to `edu`), an `edu` server (referral to `washington.edu`), a `washington.edu` server (referral to `cs.washington.edu`), and that zone's server: four round trips, with each referred server's address supplied in the additional section. If the `cs.washington.edu` servers are cached, the lookup takes one round trip, and a cached answer takes none.

## Evidence

The paper is a retrospective, so its evidence is deployment experience. The underlying network performed far worse than the design expected. Clients saw 500 ms to 5 s even from the closest root server, and queries from the ARPANET to delegated domains typically took 3 to 10 s at peak hours, with occasional 30 to 60 s worst cases. At those latencies a lookup that follows several referrals takes tens of seconds; DNS stayed usable because most lookups hit a cache, which the authors call essential to its success. Datagram access also outperformed TCP circuits and tied up fewer OS resources.

Negative responses were the main surprise: 20 to 60% of root server responses early on, and around 25% after corrective measures. Many came from old-style host names and from search lists, which try several completions of a short name, so one typo produces several name errors. Negative caching, added as an option, gave large performance gains.

> [!note]- What later standards fixed
> [RFC 2308](https://datatracker.ietf.org/doc/html/rfc2308) (1998) made negative caching mandatory: a resolver that caches anything must also cache negative answers, for at most the smaller of the zone's SOA minimum field and the TTL of the SOA record. The paper notes that the security of DNS depended on the integrity of network addressing, which it calls questionable once local networks and PCs were common; origin authentication was later added by DNSSEC ([RFC 4033](https://datatracker.ietf.org/doc/html/rfc4033), 2005). Dynamic update, omitted from the original design, was specified in [RFC 2136](https://datatracker.ietf.org/doc/html/rfc2136) (1997).

## Strengths of the design

The variable-depth hierarchy models name spaces after organizations, and the same structure provides natural units for delegating authority and distributing data. Caching, controlled by one per-record TTL, gives good performance and availability while keeping policy and implementation simple.

## Assumptions and limits

Caching trades consistency for availability: a change is not visible everywhere until cached copies expire, which can take up to the TTL. Distributing authority did not distribute expertise. Administrators fixed configurations until they worked rather than until they worked well, and sample TTLs of one hour in the documentation were copied while text recommending a few days was ignored.

The authors conclude that caching should handle negative responses, that removing a function from a deployed system is harder than adding one, and that distributed software should carry a version number and a queryable table of parameters. Variation in how a service is implemented is beneficial; variation in the service provided causes problems.

## Open questions

- How much of the later security work (DNSSEC, encrypted transports) could the original protocol have included without breaking its performance goals?
- Class is now almost unused outside the Internet class. Was slow type growth a format problem, or mostly the coordination problem the paper describes?

## Sources

- [Development of the Domain Name System](https://www.cs.princeton.edu/courses/archive/fall08/cos561/papers/mockapetris88.pdf) ([ACM](https://doi.org/10.1145/52324.52338))
- [RFC 1035: Domain Names, Implementation and Specification](https://datatracker.ietf.org/doc/html/rfc1035)
- [RFC 2308: Negative Caching of DNS Queries](https://datatracker.ietf.org/doc/html/rfc2308)

## Related notes

- [[systems/networks/5-application/DNS|Domain Name System (DNS)]]
- [[systems/research/networking/internet-design-philosophy|Design Philosophy of DARPA Internet Protocols]]
- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|Distributed Cache Coherence]]
- [[reference/slides/system-design-interviews|System Design Interviews]]
- [[systems/databases/distributed-data/preface|Scalable Distributed Data Systems]]
