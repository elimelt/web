---
title: eBPF
category: Operating Systems
tags:
  - ebpf
date: 2026-12-14
updated: 2026-12-22
status: evergreen
description: "Notes on eBPF in the Linux kernel: loading programs, the instruction set and JIT compiler, the verifier, maps and the ring buffer, hooks, and portability with BTF and CO-RE."
authors:
  - elimelt
  - claude-opus-5-5
---

eBPF programs run inside the Linux kernel, for example on every packet, system call or call of a chosen function. The kernel accepts a program only if it can first prove that the program is safe. Packet filters, tracers and security tools are built on eBPF.

After the overview, the notes can be read in any order.

1. [Overview](/systems/operating-systems/ebpf/overview): how a program is loaded and attached, what keeps it in the kernel after the loading process has ended, the cost of filtering packets, and the capabilities needed.
2. [Instruction set and JIT compiler](/systems/operating-systems/ebpf/isa-and-jit): how instructions are encoded and translated to x86, and what the kernel changes before it compiles them. Writing programs doesn't require this part.
3. [Verifier](/systems/operating-systems/ebpf/verifier): how the kernel tracks the possible values of each register, why it rejects some safe programs, how to rewrite them, and how verifier bugs endanger the kernel.
4. [Maps and the ring buffer](/systems/operating-systems/ebpf/maps): lost updates between CPUs, reused elements, failed updates, the choice of a map type, and wakeup flags that can leave events unread.
5. [Hooks](/systems/operating-systems/ebpf/hooks): how a program is attached to code, what each kind of hook costs, what it can break, and whether it still works after a kernel upgrade.
6. [BTF, CO-RE, helpers and kfuncs](/systems/operating-systems/ebpf/btf-and-core): how a compiled program finds struct fields (by the type information in BTF) and kernel functions (helpers and kfuncs) on another kernel, and which kernel changes go undetected.
