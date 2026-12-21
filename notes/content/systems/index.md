---
title: Systems
category: Systems
tags:
  - systems
  - scheduling
  - operating systems
  - distributed systems
  - networks
  - databases
date: 2026-07-31
updated: 2026-12-15
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Index of the systems notes, organized by operating systems, scheduling, networking, distributed systems, data systems, performance, and research papers.
sources:
  - title: "Operating Systems: Principles and Practice"
    url: https://www.kea.nu/files/textbooks/ospp/
    type: textbook
  - title: Designing Data-Intensive Applications
    url: https://dataintensive.net/
    type: book
---

Computer systems is the study of the software infrastructure on which programs run, including operating systems, networks, storage and distributed services, and the policies that allocate their resources. The section groups this material by subject rather than by source. The main branches are [[systems/operating-systems/index|operating systems]], [[systems/scheduling/index|scheduling]], [[systems/networks/index|networks]], [[systems/distributed-systems/index|distributed systems]], [[systems/databases/index|databases and data-intensive systems]], [[systems/performance/index|performance engineering]], and [[systems/research/index|systems research]].

The branches overlap by design. Scheduling is a separate branch because the same policy questions arise in CPU runtimes, packet handling, load balancing, and model serving. Networking and operating systems intersect in queues, interrupts, and resource scheduling. Distributed systems reuse ideas from networking and storage. Performance engineering concerns every branch.

## Sections

- [[systems/operating-systems/index|Operating systems]]: [[systems/operating-systems/kernels-and-processes/index|kernels and processes]], [[systems/operating-systems/concurrency/index|concurrency]], [[systems/operating-systems/memory/index|memory]], [[systems/operating-systems/storage-and-file-systems/index|storage and file systems]]
- [[systems/scheduling/index|Scheduling]]: queueing foundations, single-resource and multiprocessor policies, packet, cluster, and model-serving schedulers
- [[systems/networks/index|Networks]]: from the physical layer through transport to applications
- [[systems/distributed-systems/index|Distributed systems]]: [[systems/distributed-systems/foundations/index|foundations]], [[systems/distributed-systems/consensus-and-commit/index|consensus and commit]], [[systems/distributed-systems/replication-and-consistency/index|replication and consistency]], [[systems/distributed-systems/scaling/index|scaling]], [[systems/distributed-systems/case-studies/index|case studies]]
- [[systems/databases/index|Databases and data-intensive systems]]
- [[systems/kubernetes/index|Kubernetes internals]]: the API server and etcd, controllers, the scheduler, the kubelet and container runtimes, cgroups, Services and kube-proxy, sandboxed runtimes and virtual machines
- [[systems/security/index|Security]]: reference monitors, identity and capabilities, namespaces, seccomp, Linux Security Modules and Landlock, memory-corruption mitigations, speculative execution, runtime monitoring
- [[systems/performance/index|Performance engineering]]: bottleneck models, profiling, and [[systems/performance/microbenchmarks/index|hardware microbenchmarks]]
- [[systems/research/index|Systems research]]: [[systems/research/os-and-virtualization/index|OS and virtualization]], [[systems/research/networking/index|networking]], [[systems/research/design-principles/index|design principles]], [[systems/research/methods/index|research methods]]
