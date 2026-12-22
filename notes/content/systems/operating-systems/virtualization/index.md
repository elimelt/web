---
title: Virtualization and Hypervisors
category: Operating Systems
tags:
  - operating systems
  - virtualization
  - hypervisors
  - kvm
  - qemu
date: 2026-12-15
updated: 2026-12-22
status: evergreen
description: A six-part series on hardware virtualization with KVM and QEMU, from the Popek and Goldberg conditions and the three ways x86 met them to VM exits, two-dimensional address translation, virtio, live migration and virtual machine introspection. Measurements come from a KVM guest and from QEMU guests run under emulation.
authors:
  - elimelt
  - claude-opus-5-5
sources:
  - title: "Popek and Goldberg (1974), Formal Requirements for Virtualizable Third Generation Architectures, CACM 17(7)"
    url: https://doi.org/10.1145/361011.361073
    type: paper
  - title: "Kivity et al. (2007), kvm: the Linux Virtual Machine Monitor, Ottawa Linux Symposium"
    url: https://www.kernel.org/doc/ols/2007/ols2007v1-pages-225-230.pdf
    type: paper
  - title: "Linux kernel documentation, The Definitive KVM (Kernel-based Virtual Machine) API Documentation"
    url: https://docs.kernel.org/virt/kvm/api.html
    type: documentation
---

Linux KVM makes the Linux kernel a hypervisor, and a user-space program, QEMU or Firecracker, emulates the devices. A **hypervisor**, or virtual machine monitor, creates virtual machines, multiplexes the real hardware among them and keeps each one confined to the resources it was given. Each **virtual machine** presents the interface of a physical machine (processors, memory and devices) to a guest operating system.

Running a guest this way raises a problem at each layer of the machine. x86 could not be virtualized by trapping alone, and the processor's eventual answer, the VM exit, has a cost of its own. A TLB miss in a guest can take 24 memory references. A virtual disk needs a way to avoid an exit per request, live migration sometimes never finishes, and a host that wants a guest's process list has only the guest's raw memory to read it from.

The exit costs, cross-vCPU wakeups, page-fault counts and virtio interrupt counts were measured in a KVM guest with 4 vCPUs of an Intel Xeon (family 6, model 207). That guest has no `/dev/kvm`, so the migration and introspection experiments ran full Linux guests under QEMU's emulator, which implements the same migration and monitor interfaces KVM guests use. Each part names the source of its numbers.

## Series

1. [[systems/operating-systems/virtualization/overview|Overview]]: the Popek and Goldberg conditions, the x86 instructions that broke them, binary translation, paravirtualization and hardware assistance compared on one sequence of instructions, the cost of pure emulation measured with QEMU's code generator, and how KVM divides the work with QEMU and Firecracker.
2. [[systems/operating-systems/virtualization/cpu|The CPU: VMX, VM exits and KVM]]: root and non-root operation, the VMCS, what forces an exit, the `KVM_RUN` loop, measured exit costs, interrupt and timer virtualization, halting and halt polling, paravirtual features of KVM guests, and nested virtualization.
3. [[systems/operating-systems/virtualization/memory|Memory: shadow paging, EPT and overcommit]]: the two translations a guest access needs, shadow page tables, nested paging and its two-dimensional walk, huge pages, ballooning, free page reporting and KSM, with a measured estimate of what shadow paging would cost.
4. [[systems/operating-systems/virtualization/io|I/O: emulation, virtio and device assignment]]: trapped device registers, the virtio split virtqueue and its notification suppression, vhost, vDPA, VFIO and SR-IOV, and measured interrupts per request on a virtio disk.
5. [[systems/operating-systems/virtualization/live-migration|Live migration]]: pre-copy and its convergence condition, 27 measured QEMU migrations across dirty rates, CPU throttling, post-copy, and dirty-page tracking in KVM.
6. [[systems/operating-systems/virtualization/introspection|Virtual machine introspection]]: reading a guest from outside, the semantic gap, a reconstruction of a Linux guest's process list from its physical memory, what goes wrong when the guest keeps running, and the limits on trusting what introspection reports.

Kata Containers, Firecracker, KubeVirt and gVisor bring these mechanisms into a Kubernetes cluster, as described in [[systems/kubernetes/vms-and-sandboxes|part 8 of the Kubernetes series]].

Related notes: [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|the kernel abstraction]] (dual-mode operation and traps), [[systems/operating-systems/memory/paging|paging]] and [[systems/operating-systems/memory/tlb|the TLB]] (native address translation), and the [[systems/performance/microbenchmarks/tlb|TLB microbenchmark]], which measures two-dimensional page walks with different page sizes. The research notes on [[systems/research/os-and-virtualization/xen|Xen]] and the [[systems/research/os-and-virtualization/exokernel|exokernel]] summarize two of the original papers.
