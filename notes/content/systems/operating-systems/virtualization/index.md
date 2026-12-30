---
title: Virtualization and Hypervisors
category: Virtualization and Containers
tags:
  - virtualization
date: 2026-12-15
updated: 2026-12-22
status: evergreen
description: "Six notes on virtual machines: hypervisor designs, how KVM virtualizes the processor, memory and devices, live migration between hosts, and reading a guest's state from outside."
authors:
  - elimelt
  - claude-opus-5-5
---

These six notes cover how a hypervisor, the program that runs virtual machines, gives a guest a processor, memory and devices. They also cover moving a running guest to another host and inspecting it from outside.

<span id="first-the-simplest-hypervisor"></span>

## Hypervisor designs

- [Part 1: Overview](/systems/operating-systems/virtualization/overview): trap-and-emulate, the x86 instructions that break it, and the alternatives of binary translation, paravirtualization in [Xen](/systems/research/os-and-virtualization/xen) and hardware support.

<span id="one-machine-piece-by-piece"></span>

## Processor, memory and devices

- [Part 2: The CPU, VM exits and KVM](/systems/operating-systems/virtualization/cpu): a small virtual machine built on KVM, which operations leave the guest and what that costs, how exits are avoided, and nested virtualization.
- [Part 3: Memory](/systems/operating-systems/virtualization/memory): why memory freed in a guest isn't returned to the host, and why translating one address can take 24 memory reads. It assumes [paging](/systems/operating-systems/memory/paging), but not part 2.
- [Part 4: I/O](/systems/operating-systems/virtualization/io): emulated devices, virtio and device assignment. Reading a block takes 26 register accesses on an emulated IDE disk and one on a virtio disk. It assumes part 2.

<span id="from-outside"></span>

## Migration and introspection

Both notes are easier after part 3.

- [Part 5: Live migration](/systems/operating-systems/virtualization/live-migration): pre-copy and post-copy, the shortest pause that pre-copy can reach, and what to change if it is too long.
- [Part 6: Virtual machine introspection](/systems/operating-systems/virtualization/introspection): what a host can learn from a guest's memory, and which parts of it the guest can falsify.

## Related notes and test setup

In Kubernetes a pod can run in a virtual machine of its own. [Sandboxes and VMs for pods](/systems/kubernetes/vms-and-sandboxes) covers when to use one.

The machine used for these notes was itself a guest, so experiments that needed a host ran in an emulator. Each note says which of its results come from there.
