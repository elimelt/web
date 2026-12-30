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
description: "Eleven systems papers in the order they were published, with what each one argues, and where to find the notes on papers kept elsewhere."
---

Eleven papers, oldest first. Start with end-to-end arguments, which needs little background. Clark's 1988 paper on the internet protocols reads better after it, and Xen after the exokernel.

| Year | Paper | What it argues |
| --- | --- | --- |
| 1974 | [[systems/research/os-and-virtualization/unix-timesharing-system\|Unix]] | With a few calls for files and processes, the rest can be ordinary programs. |
| 1983 | [[systems/research/design-principles/hints-for-computer-system-design\|Lampson's hints]] | Act on a quick guess, as long as something slower and right can check it. |
| 1984 | [[systems/research/networking/end-to-end-arguments-in-sys-design\|End-to-end arguments]] | Only the two ends can know that a transfer worked. |
| 1988 | [[systems/research/networking/internet-design-philosophy\|Internet protocols]] | The internet has its shape because surviving failures came first. |
| 1988 | [[systems/research/networking/development-of-the-dns\|The Domain Name System]] | Names can live in a database that no one machine holds. |
| 1995 | [[systems/research/os-and-virtualization/exokernel\|Exokernel]] | A kernel should protect resources and leave managing them to programs. |
| 2003 | [[systems/research/os-and-virtualization/xen\|Xen]] | Adapt the guest kernel, and many can share an x86 machine at little cost. |
| 2005 | [[systems/research/design-principles/locality-principle\|The locality principle]] | Programs use a few pages at a time, and memory can be managed around that. |
| 2007 | [[systems/research/data-center-power-provisioning\|Power provisioning]] | Different services rarely peak at the same moment, so a site can hold more servers. |
| 2008 | [[systems/research/klee\|KLEE]] | A solver can find the inputs that testing misses. |
| 2009 | [[systems/research/os-and-virtualization/barrelfish\|The multikernel]] | Cores should send messages and share no kernel state. |

To compare papers on one subject, use the pages for [[systems/research/os-and-virtualization/index|operating systems]], [[systems/research/networking/index|networking]] and [[systems/research/design-principles/index|design principles]]. If reading papers is itself new to you, go to [[systems/research/methods/index|research methods]].

Other papers sit with their subject: [[systems/distributed-systems/case-studies/index|Google's and Amazon's storage systems]], [[systems/distributed-systems/foundations/ordering-events-in-distributed-systems|Lamport's clocks]], [[systems/distributed-systems/consensus-and-commit/paxos-made-simple|Paxos]], and several under [[ml/index|machine learning]]. The [papers tag](/tags/papers) lists them all.
