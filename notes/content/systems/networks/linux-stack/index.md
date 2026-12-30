---
title: A packet through the Linux network stack
category: Networks
tags:
  - linux
date: 2026-12-29
authors:
  - elimelt
status: evergreen
description: "Seven notes on what Linux does with a packet between the network card and your program, in the order in which a packet meets it, measured on Linux 6.18."
sources:
  - title: "Linux v6.18, source code"
    url: https://github.com/torvalds/linux/tree/v6.18
    type: source
  - title: "Linux v6.18, NAPI"
    url: https://github.com/torvalds/linux/blob/v6.18/Documentation/networking/napi.rst
    type: documentation
---

A network card puts a packet into memory and interrupts a CPU. A little later `recv` returns in the program that was waiting for it. If that program was asleep on another, idle CPU, then for most of the time in between nobody was working on the packet at all.

These seven notes look for that time and explain it. They go the way a packet goes: in from the card, up to the program, out again, and finally past most of the kernel.

1. [One packet, end to end](/systems/networks/linux-stack/one-packet). One recorded packet, stamped at every stage. You move the program to another CPU, or never let it sleep, and see which part of the wait goes away. Start here, because most of the other notes enlarge one piece of this drawing.
2. [Interrupts and polling](/systems/networks/linux-stack/interrupts-and-polling). At the card. Turn up the rate until a CPU is so busy being interrupted that the program gets no packets at all. Then see how Linux takes more packets for each interrupt the faster they come, and why the program can still end up with nothing.
3. [Socket buffers and merging](/systems/networks/linux-stack/merging-packets). Before IP. Eight packets of one connection go up as a single buffer. Exchange two neighbours, and it takes four. From there on the kernel works per buffer and not per packet, so packets that arrive in order cost less CPU time.
4. [TCP receive and wakeups](/systems/networks/linux-stack/tcp-receive-and-wakeups). At the socket. A server sleeps beside two thirds of a request, and every part of the kernel has done its job. A wakeup says that something changed and never how much is there. The rules of `epoll` follow from that.
5. [One flow, several cores](/systems/networks/linux-stack/several-cores). The same path when one CPU isn't enough. One core drops packets while three are nearly idle, because a hash deals out the flows and can't see which one is big. You deal them again, and find out what can't be split.
6. [The way out](/systems/networks/linux-stack/the-way-out). A small packet has to wait behind a backup even when the scheduler lets it go first. At each queue on the way down the note asks who can still overtake there. You look for the fewest bytes that keep the wire busy.
7. [Skipping the stack](/systems/networks/linux-stack/skipping-the-stack). The places where a packet can leave early, what each saves, and what you give up there. Drop a packet in the driver, for example, and `tcpdump` never sees it.

Notes 2 to 4 follow the way in and are best read in order. Note 5 builds on them. Note 6 can be read alone, and note 7 makes most sense once you know from the others what is being skipped.

## What you should know already

The series is for people who write or run network programs on Linux and want to know where the time goes. It expects you to know what a system call is and what [TCP](/systems/networks/4-transport/TCP) promises. The [Socket reference](/systems/networks/sockets) covers the calls a program makes, and [program types and hooks](/systems/operating-systems/ebpf/hooks) the places where an eBPF program can attach, which helps with notes 1 and 7. You don't need to have read kernel code. Where a few lines of it carry the point, they are on the page, and most other claims about the kernel link to the line of Linux 6.18 that they rest on.

## The machine

Everything was measured on one virtual machine with four virtual CPUs (Intel Xeon, 2.3 GHz) and Linux 6.18.44. Interrupts, and waking a CPU that has halted, cost far more there than on real hardware. So take the causes and the order of things from these notes, and not the microseconds.

Its one network card is virtual and has a single receive queue. What only a real card can do, such as spreading flows over several queues, is explained from the source or from other people's measurements, and the note says which. The programs, scripts and recorded data are linked at the end of each note.
