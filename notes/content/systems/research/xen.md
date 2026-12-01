---
title: Xen and the Art of Virtualization
aliases:
  - systems-research/xen
category: Systems Research
tags:
  - virtualization
  - hypervisor
  - xen
  - operating-system
  - systems
  - paper-notes
date: 2025-01-26
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Review notes on the Xen paper (SOSP 2003), covering why x86 motivated paravirtualization, Xen's guest interface, porting cost, and the evaluation.
sources:
  - title: Xen and the Art of Virtualization (SOSP 2003)
    url: https://www.cl.cam.ac.uk/research/srg/netos/papers/2003-xensosp.pdf
    type: paper
  - title: The Paravirtualization Spectrum, part 1 (Xen Project blog)
    url: https://xenproject.org/blog/the-paravirtualization-spectrum-part-1-the-ends-of-the-spectrum/
    type: article
  - title: Paravirt_ops (Linux kernel documentation)
    url: https://docs.kernel.org/virt/paravirt_ops.html
    type: documentation
---

Paravirtualization is a form of virtualization in which the guest operating system is modified to run on a hypervisor and requests privileged operations through explicit calls to it, instead of running unmodified on emulated hardware. [Xen and the Art of Virtualization](https://www.cl.cam.ac.uk/research/srg/netos/papers/2003-xensosp.pdf) (Barham et al., SOSP 2003) presents Xen, a paravirtualizing hypervisor, together with the interface that keeps the required guest modifications small and an evaluation against native Linux and full virtualization.

In plain terms, the guest kernel is ported to a machine whose privileged operations are calls into the hypervisor (hypercalls). Applications are not changed, because the guest keeps its system-call interface.

## Citation

- [Xen and the Art of Virtualization](https://www.cl.cam.ac.uk/research/srg/netos/papers/2003-xensosp.pdf), Barham et al., SOSP 2003.

## Problem

Full virtualization presents a complete copy of the hardware so an unmodified OS can run on it. The classic method is [[systems/operating-systems/v1-kernels-and-processes/2-the-kernel-abstraction#Virtual Machines|trap and emulate]]: run the guest kernel without privilege and emulate each privileged instruction when it traps. The x86 of 2003 did not allow this: some privileged instructions, executed without privilege, fail silently instead of trapping. VMware therefore rewrote guest machine code at run time to insert traps, and kept shadow copies of the guest page tables, which makes page-table updates expensive.

Hiding the hardware also costs correctness and performance. A guest that sees only virtual time handles TCP timeouts poorly, and one that cannot see real machine addresses cannot use superpages.

## Main idea

Xen is a hypervisor that runs multiple [[systems/operating-systems/v1-kernels-and-processes/1-introductions|operating systems]] on the same hardware through **paravirtualization**. Guest OSes are modified to be aware of the hypervisor and make calls to it for access to hardware features. Xen implements efficient mechanisms for memory management, scheduling, event delivery, and I/O inside the hypervisor, and delegates resources to guests through them. Policy lives in a privileged guest, **Domain0** (Xen calls each virtual machine a domain), which alone can create domains and set their resource shares. The paper demonstrates the resulting performance on **XenoLinux**, their port of Linux 2.4.

Control transfers in both directions, hypercalls going down and events coming back up:

```mermaid
flowchart TD
    subgraph GUESTS[Paravirtualized guests]
        D0[Domain0, control software]
        G1[XenoLinux]
        G2[Another ported guest OS]
    end
    XEN[Xen hypervisor, memory management, scheduling, event delivery, I/O]
    HW[Hardware]
    D0 -- control interface --> XEN
    G1 -- hypercalls --> XEN
    G2 -- hypercalls --> XEN
    XEN -- events --> G1
    XEN -- events --> G2
    XEN --> HW
    style GUESTS fill:#e8f5e9,stroke:#2e7d32
    style XEN fill:#e3f2fd,stroke:#1565c0
```

## How the interface works

**CPU.** Xen runs in ring 0, the most privileged x86 [[systems/operating-systems/v1-kernels-and-processes/2-the-kernel-abstraction#Dual-Mode Operation|protection level]]. The guest kernel moves to ring 1, which no common x86 OS used, and applications stay in ring 3. A privileged instruction issued by the guest kernel now traps to Xen.

**Memory.** Xen occupies the top 64 MB of every address space, so entering and leaving the hypervisor needs no [[systems/operating-systems/lecture-notes/tlb|TLB]] flush. Guests own their hardware page tables but cannot write to them directly. Each update goes through Xen, which checks that a guest maps only pages it owns, and guests batch updates into one hypercall.

**Exceptions.** Guests register exception handlers with Xen, and the system-call handler can be a fast handler that the processor enters directly, bypassing Xen. Page faults cannot bypass it, because only ring 0 can read the faulting address from register CR2.

**I/O.** Xen exports simple virtual network and block devices instead of emulating real ones. Requests and responses move through descriptor rings in memory shared with Xen, and completions arrive as asynchronous events.

## Key insights

A guest that is aware of virtualization can operate correctly (clocks, paging) and efficiently (fast handlers). Paravirtualization improves performance substantially over full virtualization at the cost of modifying the guest, and Xen keeps the modification small by exposing a simple interface. Porting Linux changed or added 2995 lines, 1.36% of the x86 Linux code base.

Because most operations require no emulation, their latency and throughput overheads are low.

## Evidence

The paper compares native Linux, XenoLinux, VMware Workstation 3.2 (full virtualization) and User-Mode Linux (Linux run as a process on Linux). XenoLinux matches native Linux on the CPU-bound SPEC CINT2000; the gaps appear on workloads that enter the kernel often. On the SPEC WEB99 web-server benchmark, native Linux scores 518, XenoLinux 514, VMware 150 and User-Mode Linux 172. On the OSDB-OLTP database benchmark XenoLinux reaches 95% of native throughput and VMware 12%.

In lmbench, `fork` and `exec` are slower under Xen because each new address space needs validated page-table updates.

With 128 domains each running a CPU-bound workload, Xen loses 7.5% of total throughput relative to native Linux. The hypervisor keeps a fixed 20 kB of state per domain.

## Assumptions and limits

Guest OSes require modification, which raises the cost of adopting Xen for any new OS. At publication the Windows XP port ran only simple user-space processes and the NetBSD port was at an early stage. Xen at the time also lacked SMP support inside guests, so some workloads remained much faster on native hardware.

## Open questions

- Could guest OSes be ported to hypervisor-awareness automatically or programmatically? Could new OS implementations conform to an interface that makes them hypervisor-compliant by construction? Linux later took the second route: with [pv_ops](https://docs.kernel.org/virt/paravirt_ops.html), one kernel binary runs natively or as a guest. Hardware virtualization extensions from Intel and AMD later let Xen run [unmodified guests](https://xenproject.org/blog/the-paravirtualization-spectrum-part-1-the-ends-of-the-spectrum/), often with paravirtualized drivers.
- Has anyone worked on detecting hot spots, routines a guest calls constantly, and automatically registering fast handlers for them in the hypervisor?

## Sources

- [Xen and the Art of Virtualization](https://www.cl.cam.ac.uk/research/srg/netos/papers/2003-xensosp.pdf), Barham et al., SOSP 2003.
- [The Paravirtualization Spectrum, part 1](https://xenproject.org/blog/the-paravirtualization-spectrum-part-1-the-ends-of-the-spectrum/)
- [Paravirt_ops](https://docs.kernel.org/virt/paravirt_ops.html)

## Related notes

- [[systems/research/exokernel|Exokernel]]
- [[systems/research/barrelfish|The Multikernel]]
- [[systems/operating-systems/v1-kernels-and-processes/1-introductions|What Is an Operating System?]]
- [[systems/operating-systems/v1-kernels-and-processes/2-the-kernel-abstraction|The Kernel Abstraction]]
- [[systems/operating-systems/lecture-notes/tlb|Translation Lookaside Buffer (TLB)]]
