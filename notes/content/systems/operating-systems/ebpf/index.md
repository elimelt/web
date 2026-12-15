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

eBPF (extended Berkeley Packet Filter) is the Linux kernel's facility for running programs supplied from user space at defined points in the kernel, called hooks. A program is written in a 64-bit virtual instruction set, checked by the verifier for memory safety and termination, compiled to native code, and keeps state in kernel objects called maps.

A kernel module is trusted because a privileged user installed it. An eBPF program is trusted because the kernel has checked it, and that check shapes the whole design: what the instruction set looks like, what a program may call, how its data structures avoid locks and allocation, and what a program costs at each kind of hook. Linux uses the mechanism for packet processing at the network driver, for tracing kernel and user functions, for security policy at permission checks and, since Linux 6.12, for CPU scheduling.

Each part has an interactive figure that runs or replays the real mechanism, and the measurements were taken on Linux 6.18 in a 4-vCPU virtual machine. Kprobes, BPF trampolines (and with them fentry, fexit and LSM programs), sched_ext and the BPF interpreter were unavailable there, and each part says where that limits what was measured.

## Series

1. [[systems/operating-systems/ebpf/overview|Overview]]: classic BPF and why forward-only jumps made it safe, why pointers and calls required a verifier instead, what a program may not do, who may load one, and the time a packet filter saves when it runs in the kernel.
2. [[systems/operating-systems/ebpf/isa-and-jit|Instruction set and JIT compiler]]: the register file and calling convention chosen to match x86-64 and arm64, 32-bit subregisters, ISA versions, calls and tail calls, the code the x86-64 JIT emits and the cost of JIT compilation.
3. [[systems/operating-systems/ebpf/verifier|The verifier]]: the abstract state, pruning and precision, loops, reference tracking, the hardening against speculative execution, verifier bugs, and measured verification cost.
4. [[systems/operating-systems/ebpf/maps|Maps and the ring buffer]]: map semantics, allocation and locking in contexts that cannot sleep, measured lookup and update cost by map type, and the ring buffer's reserve, commit and wakeup protocol.
5. [[systems/operating-systems/ebpf/hooks|Program types and hooks]]: what a program type fixes, BPF links and multi-program attachment, how tracepoints, kprobes, trampolines and uprobes transfer control, and the measured cost per event.
6. [[systems/operating-systems/ebpf/btf-and-core|BTF, CO-RE, helpers and kfuncs]]: why BPF has its own type format, how CO-RE relocations make one compiled program run on kernels with different structure layouts, and the stability of helpers compared with kfuncs.
