---
title: Systems
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "The nine sections of the systems notes, what each covers and which sections it assumes."
sources:
  - title: "Operating Systems: Principles and Practice"
    url: https://www.kea.nu/files/textbooks/ospp/
    type: textbook
  - title: Designing Data-Intensive Applications
    url: https://dataintensive.net/
    type: book
---

These notes cover the software and protocols that programs run on. If you are new to the field, start with operating systems or networks, which assume no other section.

## Inside one machine

- [[systems/operating-systems/index|Operating systems]] covers processes, concurrency, scheduling, memory and storage. Three series go further: [[systems/operating-systems/memory/index|memory management]], from page tables to Linux under memory pressure; [[systems/operating-systems/ebpf/index|eBPF]], for running small programs inside the Linux kernel; and [[systems/operating-systems/virtualization/index|virtualization]], on hypervisors and live migration.
- [[systems/security/index|Security]] covers permissions, containers, system call filters, memory corruption and speculative execution on Linux. It assumes that you know what a system call is. A second series, on [[systems/security/red-and-blue/index|red and blue teaming]], covers attacks on services, accounts and networks, and the defenses.

## Between machines

- [[systems/networks/index|Networks]] goes from signals on a wire to HTTP. The series on the [[systems/networks/linux-stack/index|Linux network stack]] also needs a little of operating systems, namely what a system call is.
- [[systems/distributed-systems/index|Distributed systems]] covers ordering, replication, consensus and sharding among machines that can fail. Begin with the [[systems/distributed-systems/foundations/index|foundations]].
- [[systems/databases/index|Databases]] covers data models, storage engines, crash recovery, transactions and query planning. The note on replication is easier after distributed systems.
- [[systems/kubernetes/index|Kubernetes]] covers the parts of a cluster, from the API server to the container runtime. The parts on resources and isolation build on operating systems and security.

<span id="at-every-scale"></span>

## Scheduling, performance and papers

- [[systems/scheduling/index|Scheduling]] covers the order in which processors, network links, clusters and model servers do their work, and the queueing theory for it.
- [[systems/performance/index|Performance engineering]] covers finding what limits a program: profiling, latency under load, the speedup from more cores, and microbenchmarks.
- [[systems/research/index|Systems research]] has notes on papers from 1974 on, and on how to read and review them.
