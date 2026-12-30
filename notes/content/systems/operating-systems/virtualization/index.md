---
title: Virtualization and Hypervisors
category: Virtualization and Containers
tags:
  - virtualization
date: 2026-12-15
updated: 2026-12-22
status: evergreen
description: "Six notes on when a hypervisor has to step in, for one piece of the machine after another: processor, memory, devices, and then the whole guest as it is moved to another host or watched from outside."
authors:
  - elimelt
  - claude-opus-5-5
---

A virtual machine is fast for as long as the hypervisor, the program that runs it, stays out of its way. It can't always, and the reasons differ for each part of the machine.

## First, the simplest hypervisor

[Part 1](/systems/operating-systems/virtualization/overview) builds a small hypervisor and breaks it with two x86 instructions that it never hears about. Then it compares three ways out: rewrite the guest's code as it runs, change its source as [Xen](/systems/research/os-and-virtualization/xen) did, or give the processor a mode for guests.

## One machine, piece by piece

**The processor.** In a guest, asking the processor for its model with `cpuid` can take as long as seventy system calls. [Part 2](/systems/operating-systems/virtualization/cpu) has one test for whether an operation must leave the guest: who holds what it needs?

**Memory.** When a guest frees memory, the host doesn't get it back. [Part 3](/systems/operating-systems/virtualization/memory) explains why, and why translating a single address can take 24 reads of memory. It needs [paging](/systems/operating-systems/memory/paging), but not part 2.

**Disks and network cards.** Reading a block takes 26 register accesses on an emulated IDE disk and one on a virtio disk. In [part 4](/systems/operating-systems/virtualization/io) you write the routine that lets a device sleep without missing a request. Read part 2 first.

## From outside

**Moving a running guest.** Some migrations never finish, however long you wait. After [part 5](/systems/operating-systems/virtualization/live-migration) you can compute the shortest stop that waiting can buy, and choose what to change if that is too long.

**Looking into a guest.** The host can read all of a guest's memory, and the guest can put lies there. [Part 6](/systems/operating-systems/virtualization/introspection) finds out what the guest can't fake. Parts 5 and 6 are easier after part 3.

In Kubernetes a pod can have a virtual machine to itself, and [the note on sandboxes](/systems/kubernetes/vms-and-sandboxes) says when to ask for one.

The machine used for these notes was itself a guest, so experiments that needed a host ran in an emulator. Each note says which of its results come from there.
