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
updated: 2026-12-22
status: evergreen
description: "A six-part series on eBPF in Linux that runs from what eBPF is and where it runs, through the instruction set and JIT compiler, the verifier, maps and the ring buffer, and program types with their measured per-event cost, to BTF and CO-RE. The experiments ran on Linux 6.18."
authors:
  - elimelt
  - claude-opus-5-5
sources:
  - title: "Linux kernel documentation, BPF Documentation"
    url: https://docs.kernel.org/bpf/index.html
    type: documentation
  - title: "Thaler and Iyengar (2024), RFC 9669: BPF Instruction Set Architecture (ISA)"
    url: https://www.rfc-editor.org/rfc/rfc9669
    type: rfc
---

eBPF (extended Berkeley Packet Filter) is the Linux kernel's facility for running programs supplied from user space at defined points in the kernel, called hooks. A program is written in a 64-bit virtual instruction set and checked by the verifier for memory safety and termination. The kernel then compiles it to native code, and the program keeps state in kernel objects called maps.

Because the kernel runs a program only after the verifier has accepted it, that check shapes the instruction set, what a program may call, how its data structures avoid locks and allocation, and what a program costs at each kind of hook.

Linux uses the mechanism for packet processing at the network driver, for tracing kernel and user functions, for security policy at permission checks and, since Linux 6.12, for CPU scheduling.

The interactive figures run or replay the real mechanism. The measurements come from Linux 6.18 in a 4-vCPU virtual machine. Kprobes, BPF trampolines (and with them fentry, fexit and LSM programs), sched_ext and the BPF interpreter were unavailable there, so nothing that depends on them was measured.

## Series

1. [[systems/operating-systems/ebpf/overview|Overview]]: classic BPF and why forward-only jumps made it safe, why pointers and calls required a verifier instead, what a program may not do, who may load one, and the time a packet filter saves when it runs in the kernel.
2. [[systems/operating-systems/ebpf/isa-and-jit|Instruction set and JIT compiler]]: the register file and calling convention chosen to match x86-64 and arm64, 32-bit subregisters, ISA versions, calls and tail calls, the code the x86-64 JIT emits and the cost of JIT compilation.
3. [[systems/operating-systems/ebpf/verifier|The verifier]]: the abstract state, pruning and precision, loops, reference tracking, the hardening against speculative execution, verifier bugs, and measured verification cost.
4. [[systems/operating-systems/ebpf/maps|Maps and the ring buffer]]: map semantics, allocation and locking in contexts that cannot sleep, measured lookup and update cost by map type, and the ring buffer's reserve, commit and wakeup protocol.
5. [[systems/operating-systems/ebpf/hooks|Program types and hooks]]: what a program type fixes, BPF links and multi-program attachment, how tracepoints, kprobes, trampolines and uprobes transfer control, and the measured cost per event.
6. [[systems/operating-systems/ebpf/btf-and-core|BTF, CO-RE, helpers and kfuncs]]: why BPF has its own type format, how CO-RE relocations make one compiled program run on kernels with different structure layouts, and the stability of helpers compared with kfuncs.
