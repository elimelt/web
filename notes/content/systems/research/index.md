---
title: Systems Research
category: Essays and Practice
tags:
  - papers
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Eleven systems papers in order of publication, with the main claim of each, and links to notes on other papers."
---

These notes cover eleven systems papers from 1974 to 2009. The end-to-end arguments need little background and prepare for Clark's 1988 paper on the Internet protocols. The exokernel paper prepares for Xen.

| Year | Paper | Main claim |
| --- | --- | --- |
| 1974 | [[systems/research/os-and-virtualization/unix-timesharing-system\|Unix]] | Given a few system calls for files and processes, the rest can be ordinary programs. |
| 1983 | [[systems/research/design-principles/hints-for-computer-system-design\|Lampson's hints]] | A system can act on a hint that may be wrong if a reliable check follows. |
| 1984 | [[systems/research/networking/end-to-end-arguments-in-sys-design\|End-to-end arguments]] | Only the two ends can establish that a transfer worked. |
| 1988 | [[systems/research/networking/internet-design-philosophy\|Internet protocols]] | The Internet's design puts survival of failures first. |
| 1988 | [[systems/research/networking/development-of-the-dns\|The Domain Name System]] | No one machine has to hold the database of names. |
| 1995 | [[systems/research/os-and-virtualization/exokernel\|Exokernel]] | A kernel should protect resources and leave their management to programs. |
| 2003 | [[systems/research/os-and-virtualization/xen\|Xen]] | Modified guest kernels can share an x86 machine at low overhead. |
| 2005 | [[systems/research/design-principles/locality-principle\|The locality principle]] | Programs use a few pages at a time, and memory management can rely on it. |
| 2007 | [[systems/research/data-center-power-provisioning\|Power provisioning]] | Services rarely peak together, so a site can hold more servers. |
| 2008 | [[systems/research/klee\|KLEE]] | A constraint solver can find the inputs that testing misses. |
| 2009 | [[systems/research/os-and-virtualization/barrelfish\|The multikernel]] | Cores should exchange messages and share no kernel state. |

The papers are also listed by subject: [[systems/research/os-and-virtualization/index|operating systems]], [[systems/research/networking/index|networking]] and [[systems/research/design-principles/index|design principles]]. [[systems/research/methods/index|Research methods]] covers how to read a paper.

Other papers are with their subject: [[systems/distributed-systems/case-studies/index|Google's and Amazon's storage systems]], [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|Lamport's clocks]], [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos]], and several under [[ml/index|machine learning]]. The [papers tag](/tags/papers) lists them all.
