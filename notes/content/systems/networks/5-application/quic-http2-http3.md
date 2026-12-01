---
title: QUIC, HTTP/2, and HTTP/3
category: Networks
tags:
  - quic
  - http2
  - http3
  - transport protocols
  - web performance
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: The evolution from HTTP/1.1's connection-per-request model through HTTP/2 multiplexing to QUIC and HTTP/3, traced through one problem, head-of-line blocking, as it moves down the stack until a redesigned transport removes it.
sources:
  - title: RFC 9000, QUIC - A UDP-Based Multiplexed and Secure Transport
    url: https://www.rfc-editor.org/rfc/rfc9000
    type: spec
  - title: RFC 9114, HTTP/3
    url: https://www.rfc-editor.org/rfc/rfc9114
    type: spec
  - title: RFC 9113, HTTP/2
    url: https://www.rfc-editor.org/rfc/rfc9113
    type: spec
  - title: Langley et al. (2017), The QUIC Transport Protocol - Design and Internet-Scale Deployment
    url: https://dl.acm.org/doi/10.1145/3098822.3098842
    type: paper
---

HTTP/2, QUIC and HTTP/3 are the successors to HTTP/1.1 in the web's protocol stack. HTTP/2 multiplexes concurrent requests as streams over one TCP connection. QUIC is a connection-oriented, encrypted, multiplexed transport over UDP, and HTTP/3 maps HTTP onto QUIC streams. [[systems/networks/5-application/HTTP|HTTP]] and [[systems/networks/4-transport/TCP|TCP]] describe the protocols they extend or replace.

Their design is organized around one recurring problem, head-of-line (HOL) blocking, in which a lost or delayed unit of data delays delivery of the data queued behind it. HTTP/2 removed HOL blocking at the application layer, which exposed it one layer down in TCP, and QUIC removed it by redesigning the transport. The three stacks are layered as follows.

```text
HTTP/1.1        HTTP/2          HTTP/3
   |               |               |
  TLS             TLS            QUIC   (streams, loss recovery,
   |               |               |     TLS 1.3 built in)
  TCP             TCP             UDP
```

## What HTTP/1.1 costs

HTTP/1.1 processes one request at a time per connection, and a response must complete before the next request is served. Pipelining is specified in the RFC but was never reliably deployed, because broken intermediaries and HOL issues led browsers to disable it. Browsers compensate by opening about 6 parallel TCP connections per origin, which multiplies handshake and slow-start costs and still serializes requests within each connection. Every new connection incurs a setup latency of 1 RTT for the TCP handshake plus 2 RTT for TLS 1.2 (1 RTT with TLS 1.3) before the first byte of the request is sent. On a 100 ms path, that is 200-300 ms of protocol overhead per connection before any content is transferred. The load time of a page composed of many small objects is dominated by these fixed costs, as the [[systems/networks/5-application/HTTP#Page load time|page-load-time section]] of the HTTP note argues.

## HTTP/2: multiplexing above TCP

HTTP/2 ([RFC 7540](https://www.rfc-editor.org/rfc/rfc7540), revised as [RFC 9113](https://www.rfc-editor.org/rfc/rfc9113)) replaced the textual protocol with binary framing and made one TCP connection carry many concurrent **streams**, each an independent request/response. Frames from different streams interleave on the connection (RFC 9113 §5), and HPACK compresses headers statefully across requests. The original design also had a stream-priority tree and server push. RFC 9113 deprecates the priority tree (§5.3.2), and [Chrome disabled server push](https://developer.chrome.com/blog/removing-push) in 2022 because its hit rates did not justify its complexity. One connection per origin replaces six, so a page load incurs one handshake and one slow-start ramp and maintains one congestion-control state.

HTTP/2 eliminates application-layer HOL blocking, since a slow response no longer blocks the connection and frames of other streams continue to flow between its frames. The remedy does not extend below the TCP boundary, as RFC 9113 notes in its introduction. **TCP delivers a single ordered byte stream**, so a single lost segment stalls delivery of *all* data behind it, including frames of streams whose own packets all arrived, until the retransmission arrives. Because multiplexing places every stream on one connection, one lost packet stalls all of them, and under loss HTTP/2 can perform *worse* than HTTP/1.1's six independent connections, which confine each loss to one-sixth of the traffic. HTTP/2 inherits two further limits from TCP. The handshake latency remains (TCP, then TLS, sequentially), and a connection is identified by its 4-tuple, so a change of network, such as from WiFi to cellular, terminates every connection.

```mermaid
flowchart TD
    subgraph H2 [HTTP/2 over TCP]
        L1[One packet lost] --> B1[TCP byte stream stalls at the gap]
        B1 --> S1[All streams blocked until retransmission lands]
    end

    subgraph H3 [HTTP/3 over QUIC]
        L2[One packet lost] --> B2[Only streams with data in that packet stall]
        B2 --> S2[Every other stream keeps delivering]
    end
```

## QUIC: rebuilding the transport on UDP

[QUIC (RFC 9000)](https://www.rfc-editor.org/rfc/rfc9000) is a connection-oriented, encrypted, multiplexed transport that runs over UDP. UDP serves as the means of deployment. Middleboxes drop or mangle unknown IP protocols, so a new transport must be carried inside an existing one, and user-space implementation lets endpoints ship protocol changes at the pace of application updates rather than OS kernel releases. [Langley et al.](https://dl.acm.org/doi/10.1145/3098822.3098842) name both, protocol entrenchment in middleboxes and implementation entrenchment in kernels, as the design drivers. The design addresses each TCP limitation directly.

- **Streams are transport objects** (RFC 9000 §2). A QUIC connection carries many streams, each with its own flow control and its own ordering, and QUIC provides no ordering between bytes of different streams. Loss recovery is per-packet and delivery is per-stream, so a lost packet stalls only the streams that had data in that packet. Transport-level HOL blocking is therefore absent by construction. Congestion control remains per-connection, so a loss still lowers the sending rate of every stream; only the delivery stall is confined.
- **One combined handshake** (§7). The transport and TLS 1.3 handshakes are combined, so a new connection completes in 1 RTT, and a resumed connection can send application data in its first flight (0-RTT). 0-RTT data has no replay protection, since an attacker can record and resend it, so each application protocol must define what it may carry ([RFC 9001 §5.6](https://www.rfc-editor.org/rfc/rfc9001#section-5.6)). For HTTP, [RFC 8470](https://www.rfc-editor.org/rfc/rfc8470) allows only safe methods such as GET in early data and lets a server refuse a request with `425 Too Early`.
- **Connection IDs in place of 4-tuples** (§5.1). A connection is named by IDs chosen by each endpoint, so it survives NAT rebinding and network migration (§9). A phone that moves from WiFi to LTE can keep its QUIC connections, whereas every TCP connection would reset. Only the client migrates, and a server that cannot route a moved connection, for example behind a load balancer keyed on the 4-tuple, disables migration with the `disable_active_migration` transport parameter.
- **Loss recovery without ambiguity.** Packet numbers increase strictly and are never reused; a retransmission carries the lost data in a *new* packet ([RFC 9002 §4.2](https://www.rfc-editor.org/rfc/rfc9002#section-4.2)). An ACK therefore identifies exactly which transmission arrived, which removes TCP's retransmission ambiguity in RTT measurement. ACK frames carry many ranges where TCP's SACK carries three, and report the receiver's ACK delay explicitly (§4.5-4.6).
- **Encryption covers the transport headers.** Payloads, ACK frames included, are encrypted, and header protection hides the packet number and several flag bits ([RFC 9001 §5.4](https://www.rfc-editor.org/rfc/rfc9001#section-5.4)); connection IDs and a few fixed bits stay visible. This serves privacy and also prevents ossification, since middleboxes cannot come to depend on fields they cannot read. Initial packets are the exception: their keys derive from a published salt and the connection ID, so they are obfuscated rather than confidential.

## HTTP/3: HTTP on QUIC

[HTTP/3 (RFC 9114)](https://www.rfc-editor.org/rfc/rfc9114) changes how HTTP is mapped onto the transport and leaves its semantics as they were. Methods, status codes, and header fields are unchanged, and the specification is largely about which QUIC stream carries what. Each request/response pair is carried on its own client-initiated bidirectional QUIC stream (§4.1). Request concurrency is delegated to the transport, and unlike HTTP/2, HTTP/3 has no stream layer of its own.

Header compression changes because of HOL blocking. HPACK assumes a total order of header blocks across all streams to keep both dynamic tables in sync, which QUIC's independent streams cannot guarantee. **QPACK** ([RFC 9204](https://www.rfc-editor.org/rfc/rfc9204)) sends dynamic-table insertions on a dedicated unidirectional encoder stream, and the decoder acknowledges them on its own decoder stream (§4.2). A header block that references an unacknowledged entry blocks its stream until the insertion arrives, so the decoder caps how many streams may block (`SETTINGS_QPACK_BLOCKED_STREAMS`, default 0). At the default the encoder references only acknowledged entries and sends literals otherwise, giving up some compression to keep streams independent (§2.1.2).

Prioritization was dropped from the core spec, following HTTP/2's deprecated tree, in favor of the Extensible Priorities scheme ([RFC 9218](https://www.rfc-editor.org/rfc/rfc9218)), which both versions can use. Discovery is via the `Alt-Svc` header (§3.1.1) or DNS HTTPS records ([RFC 9460](https://www.rfc-editor.org/rfc/rfc9460)), since a client has no other means of learning that an origin accepts QUIC over UDP.

The protocols differ most under failure. Consider a 1 MB page of 50 resources on a 100 ms path with 1% packet loss. The page is about 700 full-size packets, so about 7 are lost. Over HTTP/2, each loss stalls every stream still in flight for roughly one RTT, about 100 ms, while TCP's fast retransmit fills the gap. Over HTTP/3, each loss stalls only the stream whose data the packet carried, and the rest continue to deliver. When the network changes, HTTP/2 connections all reset and repeat the handshake, while HTTP/3 connections can migrate and continue.

## Measured impact

Google's deployment paper ([Langley et al. 2017](https://dl.acm.org/doi/10.1145/3098822.3098842)) reports the largest published QUIC dataset. At publication, QUIC carried over 30% of Google's egress traffic, an estimated 7% of all Internet traffic. Mean search latency fell 8.0% for desktop and 3.6% for mobile users, and YouTube rebuffer rates fell 18.0% for desktop and 15.3% for mobile.

The gains are concentrated where the protocol arguments predict, on slow and lossy paths. Desktop search latency improved 1.5% at the median and 16.7% at the 99th percentile. By country, India saw a 13.2% desktop improvement against 1.3% in South Korea, which had the lowest RTT and loss in the study. The paper attributes most of the search gain to the shorter handshake (about 88% of desktop connections completed in 0-RTT), with loss recovery likely contributing at high RTT. On fast, low-loss networks QUIC showed little gain and occasionally a regression: mobile latency at the 1st and 5th percentiles was slightly worse, which the authors attribute to the cost of running the protocol in user space. QUIC's benefit lies in the tail of the latency distribution and on poor networks rather than on the fast path, the same statistical pattern as in [[systems/performance/tail-latency-percentiles|Tail Latency and Percentiles]].

## Related notes

- [[systems/networks/5-application/HTTP|HTTP]]
- [[systems/networks/4-transport/TCP|TCP]]
- [[systems/networks/4-transport/UDP|UDP]]
- [[systems/networks/4-transport/flow-control|Flow control]]
- [[systems/networks/5-application/CDNs|CDNs]]
- [[systems/performance/tail-latency-percentiles|Tail Latency, Percentiles, and Queueing Distributions]]

## Sources

- [RFC 9000, QUIC: A UDP-Based Multiplexed and Secure Transport](https://www.rfc-editor.org/rfc/rfc9000); [RFC 9001, Using TLS to Secure QUIC](https://www.rfc-editor.org/rfc/rfc9001); [RFC 9002, QUIC Loss Detection and Congestion Control](https://www.rfc-editor.org/rfc/rfc9002)
- [RFC 9114, HTTP/3](https://www.rfc-editor.org/rfc/rfc9114); [RFC 9204, QPACK](https://www.rfc-editor.org/rfc/rfc9204); [RFC 9218, Extensible Prioritization Scheme for HTTP](https://www.rfc-editor.org/rfc/rfc9218)
- [RFC 9113, HTTP/2](https://www.rfc-editor.org/rfc/rfc9113), which obsoletes [RFC 7540](https://www.rfc-editor.org/rfc/rfc7540); [RFC 8470, Using Early Data in HTTP](https://www.rfc-editor.org/rfc/rfc8470)
- [Langley et al. (2017), The QUIC Transport Protocol: Design and Internet-Scale Deployment, SIGCOMM](https://dl.acm.org/doi/10.1145/3098822.3098842)
