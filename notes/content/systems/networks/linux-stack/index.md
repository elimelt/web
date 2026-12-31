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
description: "Seven notes on how Linux moves a packet between the network card and a program: interrupts, NAPI, GRO, epoll wakeups, multicore receive, transmit queues and kernel bypass, measured on Linux 6.18."
sources:
  - title: "Linux v6.18, source code"
    url: https://github.com/torvalds/linux/tree/v6.18
    type: source
  - title: "Linux v6.18, NAPI"
    url: https://github.com/torvalds/linux/blob/v6.18/Documentation/networking/napi.rst
    type: documentation
---

These seven notes follow a packet through the network stack of the Linux kernel: from the card's interrupt up to the program, back out to the wire, and along the paths that bypass most of the kernel.

1. [The receive path of one packet](/systems/networks/linux-stack/one-packet): a recorded timeline from the interrupt to the return of `recv`, and how it changes with the CPU on which the program waits and with the way it waits.
2. [Interrupts and polling](/systems/networks/linux-stack/interrupts-and-polling): receive livelock, NAPI (one interrupt, then polling), interrupt coalescing, threaded NAPI, and suspending interrupts while a program is busy.
3. [Socket buffers and merging](/systems/networks/linux-stack/merging-packets): how generic receive offload (GRO) merges the packets of a connection into one `sk_buff`, why reordering prevents it, and the CPU time that each extra buffer costs.
4. [TCP receive and wakeups](/systems/networks/linux-stack/tcp-receive-and-wakeups): level-triggered, edge-triggered and one-shot `epoll`, the least data that wakes a reader (`SO_RCVLOWAT`), and which of several sleeping workers wakes for a new connection.
5. [Receive processing on several cores](/systems/networks/linux-stack/several-cores): receive side scaling (RSS) and its software counterparts, moving a flow without reordering it, `SO_REUSEPORT`, and the limit for a single flow.
6. [The transmit path](/systems/networks/linux-stack/the-way-out): queueing disciplines, the card's transmit ring, byte queue limits (BQL), segmentation offload and TCP small queues.
7. [Bypassing the network stack](/systems/networks/linux-stack/skipping-the-stack): programs that run in the card's driver (XDP), sockets that receive from them (AF_XDP), busy polling and zero-copy receive, what each saves, and the kernel features that it gives up.

Note 1 comes first, because most of the others expand one stage of its timeline. Notes 2 to 4 follow the receive path in order, and note 5 builds on them. Note 6 can be read alone. Note 7 assumes the stages that the others describe.

<span id="what-you-should-know-already"></span>

## Prerequisites

The series is for people who write or run network programs on Linux. It assumes familiarity with [system calls](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction) and with the guarantees of [TCP](/systems/networks/4-transport/TCP). The [Socket reference](/systems/networks/sockets) covers the calls that a program makes. Notes 1 and 7 show a few lines of eBPF, and [program types and hooks](/systems/operating-systems/ebpf/hooks) explains where such a program can attach.

No experience with kernel code is needed. Many claims link to the line of Linux 6.18 that supports them.

<span id="the-machine"></span>

## Test machine

The measurements ran on a virtual machine with four CPUs and Linux 6.18.44. The hypervisor takes part in every interrupt and in every wakeup of a halted CPU. The machine was also much slower on some days than on others. The causes and the relative order of the results should carry over to other machines, but the times in microseconds are specific to this one.

The network card is virtual and has a single receive queue. Features that need a physical card, such as spreading flows over several queues, are explained from the source or from other people's measurements, and each note says which. Each note also links its programs, scripts and recorded data.
