---
title: eBPF
category: Operating Systems
tags:
  - operating systems
  - linux
  - ebpf
  - kernel
  - tracing
  - networking
date: 2026-12-14
status: evergreen
description: A six-part series on eBPF in Linux, from what it is and where it runs to its instruction set and JIT compiler, the verifier, maps and the ring buffer, program types and their measured per-event cost, and BTF and CO-RE, with experiments on Linux 6.18.
authors:
  - elimelt
sources:
  - title: "Linux kernel documentation, BPF Documentation"
    url: https://docs.kernel.org/bpf/index.html
    type: documentation
  - title: "Thaler and Iyengar (2024), RFC 9669: BPF Instruction Set Architecture (ISA)"
    url: https://www.rfc-editor.org/rfc/rfc9669
    type: rfc
---

eBPF (extended Berkeley Packet Filter) is a register-based virtual instruction set and an execution environment in the Linux kernel that runs programs loaded from user space at defined points in the kernel, called hooks. Before a program runs, the kernel's verifier checks it for memory safety and termination, and a just-in-time (JIT) compiler translates it to the machine's native instructions. Programs keep state and exchange data with user space through kernel objects called maps.

In practice eBPF is how Linux lets a privileged process add code to the kernel without writing a kernel module: packet filters and load balancers that run at the network driver, tracing tools that count or time events anywhere in the kernel or in user programs, security policies that run at the kernel's permission checks, and, since Linux 6.12, CPU schedulers.

The series starts with what eBPF is and why it exists, then follows a program through each part of the kernel that handles it. Each note has an interactive figure that runs or replays the real mechanism, and the measurements were taken on Linux 6.18 in a 4-vCPU virtual machine. Some mechanisms could not run there (kprobes, BPF trampolines and therefore fentry, fexit and LSM programs, and sched_ext), and each note says which.

## Series

1. [[systems/operating-systems/ebpf/overview|Overview]]: classic BPF and the packet filter it was designed for, what the extended version added, the life of a program from compilation to attachment, and what filtering in the kernel saves (measured).
2. [[systems/operating-systems/ebpf/isa-and-jit|Instruction set and JIT compiler]]: registers, instruction encoding and calling convention, the rewrites applied after verification, and the x86-64 code the JIT emits.
3. [[systems/operating-systems/ebpf/verifier|The verifier]]: abstract interpretation of every path, register types and value bounds, state pruning and precision tracking, and how loops, helper loops and iterators change verification cost.
4. [[systems/operating-systems/ebpf/maps|Maps and the ring buffer]]: map types and their measured lookup and update cost, and the ring buffer's reservation, commit and wakeup protocol.
5. [[systems/operating-systems/ebpf/hooks|Program types and hooks]]: what a program type determines, the hooks for tracing, networking, security and scheduling, and the measured cost per event of tracepoints, raw tracepoints, uprobes and output to user space.
6. [[systems/operating-systems/ebpf/btf-and-core|BTF, CO-RE, helpers and kfuncs]]: the kernel's type information, how one compiled program reads kernel structures whose layout differs between kernels, and the difference in stability between helpers and kfuncs.
