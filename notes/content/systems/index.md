---
title: Systems
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "What the systems notes cover, from one machine to many: where to start, and which sections lean on others."
sources:
  - title: "Operating Systems: Principles and Practice"
    url: https://www.kea.nu/files/textbooks/ospp/
    type: textbook
  - title: Designing Data-Intensive Applications
    url: https://dataintensive.net/
    type: book
---

A program rarely has anything to itself. It shares the processor and memory with other programs, the network with other senders, and often its data with copies on machines that may be down. Most of these sections take something shared and ask who decides, and what the deciding costs.

## Inside one machine

- [[systems/operating-systems/index|Operating systems]] show how one processor, one memory and one disk are made to look private to every program. Start here if the field is new to you. Three series go deeper: [[systems/operating-systems/memory/index|Linux memory under pressure]], for what happens when memory runs short, [[systems/operating-systems/ebpf/index|eBPF]], for running your own code inside the kernel, and [[systems/operating-systems/virtualization/index|virtualization]], for running a whole kernel inside another.
- [[systems/security/index|Security]] follows one request past everything that can refuse it, then looks at how attackers get round the checks. It assumes you know what a system call is.

## Between machines

- [[systems/networks/index|Networks]] go up layer by layer, from a signal on a wire to a web page, and need nothing from the other sections. Only the series on the [[systems/networks/linux-stack/index|Linux network stack]] expects you to know what a system call is.
- [[systems/distributed-systems/index|Distributed systems]] are about agreeing on anything when messages come late and machines stop without saying so. Begin with the [[systems/distributed-systems/foundations/index|foundations]].
- [[systems/databases/index|Databases]] keep data findable, and correct through crashes and simultaneous writes. The parts on replicated data are easier after distributed systems.
- [[systems/kubernetes/index|Kubernetes]] keeps containers running across a cluster. The series follows it part by part, down to what starts a container, and leans on operating systems and security.

## At every scale

- [[systems/scheduling/index|Scheduling]] asks who goes next, on one processor, a network link, a cluster or a model server, and has the queueing theory behind the answers.
- [[systems/performance/index|Performance engineering]] starts from what you see: a server that slows down under load, cores that stopped helping, one slow loop.
- [[systems/research/index|Systems research]] holds the notes on papers, from Unix onward, and on how to read them.
