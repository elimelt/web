---
title: A packet through the Linux network stack
category: Networks
tags:
  - kernel-networking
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

1. [One packet, end to end](/systems/networks/linux-stack/one-packet). A recorded packet, stamped at every stage. You choose where the program waits and how, and see which part of the delay goes away. Start here, because most of the other notes enlarge one piece of this drawing.
2. [Interrupts and polling](/systems/networks/linux-stack/interrupts-and-polling). Turn up the rate until a CPU is so busy being interrupted that the program gets no packets at all. Then see how Linux needs fewer interrupts for each packet the faster they come, and why the program still comes last.
3. [Socket buffers and merging](/systems/networks/linux-stack/merging-packets). Eight packets of one connection go up as a single buffer. Exchange two neighbours, and it takes four. IP and TCP work once per buffer, so packets that arrive in order cost less CPU time.
4. [TCP receive and wakeups](/systems/networks/linux-stack/tcp-receive-and-wakeups). The whole request has arrived, and the server sleeps beside the end of it. A wakeup says that something has happened and never how much is there, and the rules of `epoll` follow from that.
5. [One flow, several cores](/systems/networks/linux-stack/several-cores). One core drops packets while three are nearly idle, because a hash deals out the flows and can't see which one is big. You deal them again, and find out what can't be split.
6. [The way out](/systems/networks/linux-stack/the-way-out). Put a small packet first in line, and it still waits behind a backup, because nobody can overtake in the card's own queue. You look for the fewest bytes there that keep the wire busy.
7. [Skipping the stack](/systems/networks/linux-stack/skipping-the-stack). The places where a packet can leave early, what each saves, and what you give up there. Drop a packet in the driver, for example, and `tcpdump` never sees it.

Notes 2 to 4 follow the way in and are best read in order, and note 5 is easier after them. Note 6 can be read alone. Note 7 makes most sense once you know from the others what is being skipped.

## What you should know already

The series is for people who write or run network programs on Linux. It expects you to know [what a system call is](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction) and what [TCP](/systems/networks/4-transport/TCP) promises. The [Socket reference](/systems/networks/sockets) covers the calls a program makes. Notes 1 and 7 print a few lines of eBPF, and [program types and hooks](/systems/operating-systems/ebpf/hooks) explains where such a program can attach.

You don't need to have read kernel code. Where a few lines of it carry the point, they are on the page, and many claims link to the line of Linux 6.18 that they rest on.

## The machine

What was measured here ran on a virtual machine with four CPUs and Linux 6.18.44. The hypervisor takes part in every interrupt and every wakeup of a halted CPU, and the machine was much slower on some days than on others. So take the causes and the order of things from these notes, and not the microseconds.

Its network card is virtual and has a single receive queue. What only a real card can do, such as spreading flows over several queues, is explained from the source or from other people's measurements, and the note says which. Each note links its programs, scripts and recorded data.
