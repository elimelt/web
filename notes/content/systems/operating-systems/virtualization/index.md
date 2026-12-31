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

A hypervisor runs virtual machines, called guests, and gives each one a processor, memory and devices. These notes cover how it does so, and how a running guest is moved to another host or inspected from outside.

<span id="first-the-simplest-hypervisor"></span>

## Hypervisor designs

- [Part 1: Overview](/systems/operating-systems/virtualization/overview): trap-and-emulate, the x86 instructions that break it, and the alternatives of binary translation, paravirtualization in [Xen](/systems/research/os-and-virtualization/xen) and hardware support.

<span id="one-machine-piece-by-piece"></span>

## Processor, memory and devices

- [Part 2: The CPU, VM exits and KVM](/systems/operating-systems/virtualization/cpu): a small virtual machine built on KVM (the hypervisor in the Linux kernel), which operations leave the guest, what such an exit costs, how exits are avoided, and nested virtualization.
- [Part 3: Memory](/systems/operating-systems/virtualization/memory): nested and shadow page tables, why translating one address can take 24 memory reads, and how memory freed in a guest is returned to the host. It assumes [paging](/systems/operating-systems/memory/paging), but not part 2.
- [Part 4: I/O](/systems/operating-systems/virtualization/io): emulated devices, devices designed for virtual machines (virtio), and handing a real device to a guest (device assignment). Reading a block takes 26 register accesses on an emulated IDE disk and one on a virtio disk. It assumes part 2.

<span id="from-outside"></span>

## Migration and introspection

Both notes are easier after part 3.

- [Part 5: Live migration](/systems/operating-systems/virtualization/live-migration): pre-copy and post-copy, the shortest downtime that pre-copy can reach, and what to change if a migration doesn't finish.
- [Part 6: Virtual machine introspection](/systems/operating-systems/virtualization/introspection): what a host can learn from a guest's memory, and which parts of it the guest can falsify.

## Related notes and test setup

In Kubernetes a pod can run in a virtual machine of its own. [Sandboxes and VMs for pods](/systems/kubernetes/vms-and-sandboxes) covers when to use one.

The machine used for these notes was itself a guest, so experiments that needed a host ran in an emulator. Each note says which of its results come from there.
