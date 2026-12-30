---
title: Networks
category: Networks
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Where to begin if networks are new to you, which note answers a question such as why a download is slow or where some bytes went, and where the Linux kernel's side starts."
---

Nobody on the way between two programs knows very much. A switch knows what it has overheard, a router knows a next hop, and a sender knows only which answers came back, and when. These notes ask how each of them gets by on that, and what goes wrong when it isn't enough.

## If networks are new to you

Read these six in order. After them you can start anywhere.

1. [Network components and protocols](/systems/networks/0-foundation/1-network-components-and-protocols). You get the bytes of five recorded frames and find out, header by header, who reads the rest. Ethernet, IP, UDP, TCP and DNS are all such readers, and each has a note in this section.
2. [The physical layer](/systems/networks/0-foundation/2-physical-layer). The last bit of a photo is just leaving. Where is the first? Every delay is part moving and part waiting, and a faster link shortens only the waiting. The next note builds on that.
3. [Performance](/systems/networks/0-foundation/3-performance). Someone pays for ten times the bandwidth, and the download takes as long as before. You learn to tell when that will happen.
4. [Internetworking](/systems/networks/3-network/internetworking). A router finds the next link from the destination address alone. You announce a route that takes an address away from its owner, and see why nothing in the rule stops you.
5. [Transport layer overview](/systems/networks/4-transport/transport-overview). IP stops at the machine. Three packets arrive for the same port, and you say which program gets each. Then the note lists what TCP adds to IP and UDP leaves out.
6. [TCP](/systems/networks/4-transport/TCP). One whole connection, recorded. Two of its segments never arrived, and you find them the way the sender had to.

## It's slow

- **A faster link changed nothing.** Then the time probably goes into round trips. [Performance](/systems/networks/0-foundation/3-performance) says how many there are and how to get rid of some.
- **The link is half empty, and nothing gets lost.** The receiver may not be offering enough room. [Flow control](/systems/networks/4-transport/flow-control) shows where `ss` tells you so, and why asking for a larger buffer can leave you with less.
- **Everything else lags while one big transfer runs.** Packets beyond what the path holds only wait. [ACK clocking](/systems/networks/4-transport/ACK-clocking) shows where that queue forms, and [The way out](/systems/networks/linux-stack/the-way-out) how to keep it short on your own machine.
- **The page has many small files.** Is it better to keep one connection open, or to open six at a time? [HTTP](/systems/networks/5-application/HTTP) times both, and three other ways.
- **One lost packet stops every download on the page.** [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3) explains why HTTP/2 has to wait and HTTP/3 doesn't, and when that makes no difference to you.
- **One core of the server is full, and the others are idle.** A hash deals the connections out to the cores, and it can't see which one is big. In [One flow, several cores](/systems/networks/linux-stack/several-cores) you deal them again.
- **The server is on the other side of the world.** [CDNs](/systems/networks/5-application/CDNs) put one nearby. It makes a first visit faster even before it holds a copy of the page.
- **The call breaks up, though TCP loses nothing.** What TCP does about a lost packet can be the reason. [Application layer overview](/systems/networks/5-application/overview) sends one call over TCP and over UDP, and shows what the listener misses.

## Something never arrived

- **`send` succeeded, and the server never saw the bytes.** The [Socket reference](/systems/networks/sockets) lists what each call has really waited for, with programs in C and Python.
- **The bytes are in the server's socket, and the server sleeps.** [TCP receive and wakeups](/systems/networks/linux-stack/tcp-receive-and-wakeups) replays such a hang move by move, until you see what `epoll` promises and what it doesn't.
- **I sent an order, and no reply came. May I send it again?** You can't know whether it was carried out. [HTTP](/systems/networks/5-application/HTTP) says which requests are safe to repeat, and how a key makes even an order safe.
- **Nobody answered my UDP request.** [UDP](/systems/networks/4-transport/UDP) has a few lines that ask again, and counts what goes wrong when they don't check which question an answer belongs to.
- **Small requests work and large ones hang.** Some link takes only smaller packets, and the message saying so was dropped. In [ICMP](/systems/networks/3-network/ICMP) you probe a path until you've found it, the way `traceroute` does.
- **I moved a server, and some people still reach the old one.** In [DNS](/systems/networks/5-application/DNS) you are the resolver. You see why nobody can call the old address back, and what to do the day before a move.
- **Machines drop off the network, one after another.** Their address was only rented. [DHCP](/systems/networks/3-network/DHCP) lets you try how long its server can be gone.
- **Packets for the router go to some other machine.** [ARP](/systems/networks/3-network/ARP) believes whoever speaks. You forge a reply, and then watch the truth come back.
- **Someone plugged in a spare cable, and the LAN is flooded.** [Switched Ethernet](/systems/networks/2-direct-links/switching) has the storm, the protocol that prevents it, and the half minute of silence that this costs.
- **Two laptops each heard silence and sent, and both frames were lost.** Neither did anything wrong. [Wireless](/systems/networks/2-direct-links/wireless) draws who can hear whom.

## Who decides where a packet goes?

[Motivation behind the network layer](/systems/networks/3-network/motivation) starts with one Ethernet for the whole planet and counts what breaks first. In [Networking services](/systems/networks/3-network/networking-services) you switch a router off and on again, and see which conversations survive that.

[Routing](/systems/networks/3-network/routing) cuts a city off from the same map under two protocols. In one of them, routers go on quoting distances to a place that nobody can reach.

Between companies there is no map at all. [The global Internet](/systems/networks/3-network/global-internet) reads one real route, from London to Seattle, and asks what it leaves out. In [BGP](/systems/networks/3-network/BGP) you run a small network and choose whom to tell about a route. Tell the wrong neighbour, and you carry strangers' traffic for nothing.

## How do bits get across one link?

- [Media](/systems/networks/1-physical/media): why radio still arrives after ten kilometres and a signal in network cable doesn't.
- [Coding and modulation](/systems/networks/1-physical/coding-and-modulation): a wire that stays flat for a while. How many zeros was that? You look for the bits that make a receiver miscount, under five ways of sending them.
- [Framing](/systems/networks/2-direct-links/framing): where one message ends and the next begins. A single flipped bit costs one message or all of them, depending on the method.
- [Error detection and correction](/systems/networks/2-direct-links/errors): change a packet's address so that its checksum still fits. Then try the same with a CRC.
- [Automatic repeat request](/systems/networks/2-direct-links/retransmission): you are the link. Lose or delay what you like, until the receiver takes a wrong letter for a right one.
- [Multiple access](/systems/networks/2-direct-links/multiple-access): thirty stations wake at once on a shared channel, and none can see how many are waiting.
- [Information theory](/systems/networks/0-foundation/information-theory): a guessing game with English letters that ends in the most a noisy line can carry.

## Inside the Linux kernel

[A packet through the Linux network stack](/systems/networks/linux-stack) is a series of seven notes about the way between the network card and your program, recorded on a running kernel. Read it if you know what the protocols do and want to know where the microseconds go. The [Socket reference](/systems/networks/sockets) is the program's end of the same path.

## Where the ideas come from

[Three papers](/systems/research/networking) argue about what the middle of a network can be trusted with: the [end-to-end argument](/systems/research/networking/end-to-end-arguments-in-sys-design), [the goals behind TCP/IP](/systems/research/networking/internet-design-philosophy) in order of importance, and what surprised [the designers of the DNS](/systems/research/networking/development-of-the-dns). The textbook behind many of these notes is free online, and [this table](/systems/networks/reference) says which section goes with which note.
