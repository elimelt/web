---
title: Networks
category: Networks
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Where to begin if networks are new to you, which note to open when a download is slow or something never arrives, and where the Linux kernel's side starts."
---

Nobody on the way between two programs knows very much. A switch knows what it has overheard, a router knows the next hop, and a sender knows only which answers came back, and when. These notes ask how each of them gets by on that, and what goes wrong when it isn't enough.

## If networks are new to you

Read these six in order. After them you can start anywhere.

1. [Network components and protocols](/systems/networks/0-foundation/1-network-components-and-protocols). You open five recorded frames header by header, and guess each time who reads the rest: Ethernet, IP, UDP, TCP or a program.
2. [The physical layer](/systems/networks/0-foundation/2-physical-layer). The last bit of a photo is just leaving, and the first is 240 km away. A bit's delay is part moving and part waiting, and a faster link shortens only the waiting.
3. [Performance](/systems/networks/0-foundation/3-performance). Someone pays for ten times the bandwidth, and the download takes as long as before. You learn to tell when that will happen.
4. [Internetworking](/systems/networks/3-network/internetworking). A router finds the next link from the destination address alone. You announce a route until packets for someone else's address come to you.
5. [Transport layer overview](/systems/networks/4-transport/transport-overview). Three packets arrive for the same port, and you say which program gets each. Then TCP and UDP side by side.
6. [TCP](/systems/networks/4-transport/TCP). Two segments of a recorded connection never arrived, and you find them the way the sender had to.

## It's slow

- **A faster link changed nothing.** [Performance](/systems/networks/0-foundation/3-performance): the time probably goes into round trips, and some of them can be saved.
- **The link is half empty, and nothing gets lost.** [Flow control](/systems/networks/4-transport/flow-control): the receiver may not be offering enough room. `ss` shows it, and asking for a larger buffer can make it worse.
- **Everything else lags while one big transfer runs.** [ACK clocking](/systems/networks/4-transport/ACK-clocking) shows where the queue forms, and [The way out](/systems/networks/linux-stack/the-way-out) how to keep it short on your own machine.
- **The page has many small files.** [HTTP](/systems/networks/5-application/HTTP) times one connection kept open against six at a time, and three other ways.
- **One lost packet stops every download on the page.** [QUIC, HTTP/2 and HTTP/3](/systems/networks/5-application/quic-http2-http3): why HTTP/2 has to wait, why HTTP/3 doesn't, and when that makes no difference to you.
- **The server is on the other side of the world.** [CDNs](/systems/networks/5-application/CDNs) put one nearby. That makes a first visit faster even before it holds a copy of the page.
- **The call breaks up, though TCP loses nothing.** [Application layer overview](/systems/networks/5-application/overview): what TCP does about a lost packet can be the reason.
- **One core of the server is full, and the others are idle.** [One flow, several cores](/systems/networks/linux-stack/several-cores): a hash deals out the connections, and it can't see which one is big.

## Something never arrived

- **`send` succeeded, and the server never saw the bytes.** [Socket reference](/systems/networks/sockets): what each call has waited for when it returns, and what you still don't know.
- **The bytes are in the server's socket, and the server sleeps.** [TCP receive and wakeups](/systems/networks/linux-stack/tcp-receive-and-wakeups): what `epoll` promises, shown on such a hang.
- **I sent an order and got no reply. May I send it again?** [HTTP](/systems/networks/5-application/HTTP): which requests are safe to repeat, and how a key makes even an order safe.
- **Nobody answered my UDP request.** [UDP](/systems/networks/4-transport/UDP) has a few lines that ask again, and shows what goes wrong if they don't check which question an answer belongs to.
- **Small requests work and large ones hang.** [ICMP](/systems/networks/3-network/ICMP): some link takes only smaller packets, and the message saying so was dropped. You find that link, and find routers the way `traceroute` does.
- **Two laptops heard silence, both sent, and both frames were lost.** [Wireless](/systems/networks/2-direct-links/wireless): each could hear only what reached it, and the harm was done at the receiver.

## Machines can't find each other

- **I moved a server, and some people still reach the old one.** [DNS](/systems/networks/5-application/DNS): why nobody can call the old address back, and what to do before the next move.
- **Machines drop off the network, one after another.** [DHCP](/systems/networks/3-network/DHCP): their addresses were only rented. Try how long the server can be gone.
- **Packets for the router go to some other machine.** [ARP](/systems/networks/3-network/ARP) believes whoever speaks. You forge a reply, and then see it corrected.
- **Someone plugged in a spare cable, and the LAN is flooded.** [Switched Ethernet](/systems/networks/2-direct-links/switching): the storm, the protocol that prevents it, and the half minute of silence that this can cost.

## Who decides where a packet goes?

Each router looks up the next hop in a table of its own. These notes ask who fills the tables.

- [Motivation behind the network layer](/systems/networks/3-network/motivation): put the whole planet on one Ethernet, and see what breaks first.
- [Networking services](/systems/networks/3-network/networking-services): switch a router off and on again. Which conversations survive depends on what only that router knew, and a home router (NAT) knows a lot.
- [Routing](/systems/networks/3-network/routing): cut a city off from the same map under RIP and OSPF. In one of them, routers go on quoting distances to a place that nobody can reach.
- [The global Internet](/systems/networks/3-network/global-internet): between companies there is no map. One real route, from London to Seattle, and what it leaves out.
- [BGP](/systems/networks/3-network/BGP): you run a small network and choose whom to tell about a route. Tell the wrong neighbour, and you carry strangers' traffic for nothing.

## How do bits get across one link?

- [Media](/systems/networks/1-physical/media): why radio still arrives after ten kilometres, and a signal in network cable doesn't.
- [Coding and modulation](/systems/networks/1-physical/coding-and-modulation): a wire stays flat for a while. How many zeros was that? You look for the bits that make a receiver miscount.
- [Framing](/systems/networks/2-direct-links/framing): where one message ends and the next begins, and why a single flipped bit can cost one message or all of them.
- [Error detection and correction](/systems/networks/2-direct-links/errors): change a packet's address so that its checksum still fits. Then try the same with a CRC.
- [Automatic repeat request](/systems/networks/2-direct-links/retransmission): you are the link. Lose or delay what you like, until the receiver takes a wrong letter.
- [Multiple access](/systems/networks/2-direct-links/multiple-access): thirty stations wake at once on a shared channel, and none can see how many are waiting.
- [Information theory](/systems/networks/0-foundation/information-theory): how much of a text you could have guessed, and how much a noisy line can carry.

## Inside the Linux kernel

[A packet through the Linux network stack](/systems/networks/linux-stack) follows recorded packets between the network card and your program, in seven notes. Read it if you know what the protocols do and want to know where the time goes. The [Socket reference](/systems/networks/sockets) is the program's end of the same path.

## Where the ideas come from

[Three papers](/systems/research/networking) ask what to leave to the machines in the middle of a network. One makes the [end-to-end argument](/systems/research/networking/end-to-end-arguments-in-sys-design), one gives [the goals behind TCP/IP](/systems/research/networking/internet-design-philosophy) in order of importance, and in one [the designers of the DNS](/systems/research/networking/development-of-the-dns) tell what surprised them.

The textbook behind many of these notes is free online. [This table](/systems/networks/reference) says which of its sections goes with which note.
