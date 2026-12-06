---
title: "Exokernel: An Operating System Architecture for Application-Level Resource Management"
aliases:
  - systems-research/exokernel
  - systems/research/exokernel
category: Systems Research
tags:
  - operating systems
  - exokernel
  - resource management
  - paper-notes
date: 2025-01-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Review notes on the exokernel paper, which separates resource protection from resource management and moves OS abstractions into application-level library operating systems.
sources:
  - title: "Exokernel: An Operating System Architecture for Application-Level Resource Management (SOSP 1995)"
    url: https://dl.acm.org/doi/10.1145/224057.224076
    type: paper
---

The [exokernel](https://dl.acm.org/doi/10.1145/224057.224076) (Engler, Kaashoek and O'Toole, SOSP 1995) is an operating system architecture in which the kernel only multiplexes hardware resources securely, and abstractions such as virtual memory, file systems and network stacks are implemented by library operating systems at application level. The design separates resource protection, which remains in the kernel, from resource management, which moves to the application.

## Citation

- [Exokernel: An Operating System Architecture for Application-Level Resource Management](https://dl.acm.org/doi/10.1145/224057.224076), Engler, Kaashoek, and O'Toole, SOSP 1995.

## Problem

Monolithic kernels fix the interfaces and implementations of abstractions like virtual memory and the file system. An application cannot specialize them, so it uses one general implementation that favors generality over performance for any specific workload. The paper cites garbage collectors and distributed shared memory slowed by costly VM primitives (Appel and Li), and databases that emulate record storage on top of a file system (Stonebraker).

## Main idea

Management, meaning the VM policy, file system or network stack, resides in a library operating system (library OS) that the application links against and can replace or specialize. Library OSes are untrusted by the kernel, so an error in one affects only the applications that use it.

The kernel interface should sit as close to the hardware as possible: applications allocate specific resources, such as a particular physical page, by their physical names, and are told when a resource is taken away.

The exokernel moves the same abstractions above the protection boundary.

```mermaid
flowchart TD
    subgraph MONO[Monolithic]
        APP1[Application]
        K1[Kernel with VM policy, file system, network stack, protection]
        HW1[Hardware]
        APP1 --> K1
        K1 --> HW1
    end
    subgraph EXO[Exokernel]
        APP2[Application]
        LIB[Library OS with VM policy, file system, network stack]
        XK[Exokernel, secure bindings and protection only]
        HW2[Hardware]
        APP2 --> LIB
        LIB --> XK
        XK --> HW2
    end
```

## Mechanisms

A **secure binding** decouples authorization from use: the kernel checks permission once, when the library OS binds to a resource, and each later access needs only a cheap check. Aegis implements them in three ways.

- **Hardware mechanisms.** A TLB entry is a binding from a virtual page to a physical page. Physical pages are protected by self-authenticating capabilities, and the kernel requires the capability before it installs a mapping.
- **Software caching.** Aegis keeps a 4096-entry software TLB (STLB) of bindings that do not fit in the hardware TLB.
- **Downloading code.** Applications download packet filters into the kernel, which runs them on each incoming packet to find its owner; their execution time is bounded. Linux eBPF follows the same idea.

A TLB miss on Aegis shows how these fit together.

1. Aegis checks the STLB. A hit costs 18 instructions, one to two microseconds, and the entry is installed directly.
2. Otherwise Aegis forwards the fault to the library OS, which looks up the address in its own page table and raises a segmentation fault if the access is invalid.
3. For a valid access, the library OS passes Aegis the TLB entry and the capability for the physical page. Aegis checks the capability against the requested rights and installs the mapping.

The page table format belongs to the library OS; Aegis only checks ownership.

Revocation is **visible**: the kernel asks the library OS to release a resource, and the library OS chooses which instance, such as which physical page, to give up. If it does not comply in time, the **abort protocol** breaks its bindings by force and records the loss in a repossession vector so the library OS can repair its mappings.

## Why this helps

General-purpose abstractions hide resources so thoroughly that applications cannot manage them, and operations such as a page fault or an IPC pass through kernel code written for every possible caller, while a library OS implements only the cases its application needs. A kernel with few functions can also optimize them aggressively, offers fewer opportunities for defects, and gains new functionality through library OSes instead of kernel changes.

## Evidence

The authors built Aegis, an exokernel, and ExOS, a library OS, on MIPS DECstations, and compared them with Ultrix 4.2, a mature monolithic Unix, on the same machines. Aegis primitives ran 10 to 100 times faster than the corresponding Ultrix operations, and exception dispatch was five times faster than the best previously reported implementation. ExOS virtual memory and IPC ran 5 to 40 times faster than Ultrix (a pipe round trip took 14.2 µs against 199 µs), although ExOS was slower at changing the protection of 100 pages at once.

## Assumptions and limits

Compatibility work moves into user space. Each library OS maintainer becomes responsible for problems the kernel previously solved once, which is likely to reduce reliability. Third-party library OSes are difficult to trust, and unless standards for user-space OS components are both developed and widely adopted, fragmentation is a significant risk. Porting is also harder, since every library OS an application uses must be ported to the new exokernel.

Isolating library OSes is simple for private resources, but a disk shared by several applications needs protected metadata, which the 1995 paper leaves open. In the follow-up system Xok ([Kaashoek et al., SOSP 1997](https://pdos.csail.mit.edu/papers/exo-sosp97/exo-sosp97.html)), each library file system supplies deterministic functions that tell the kernel which blocks its metadata owns, so the kernel can check updates without knowing the format.

## Open questions

- Why were exokernels never adopted? I found the paper's argument fully convincing.
- Can the approach be applied to modern workloads, particularly in datacenters?
- How can malicious or destructive library OSes be prevented?

## Sources

- [Exokernel: An Operating System Architecture for Application-Level Resource Management](https://dl.acm.org/doi/10.1145/224057.224076)
- [Application Performance and Flexibility on Exokernel Systems](https://pdos.csail.mit.edu/papers/exo-sosp97/exo-sosp97.html)

## Related notes

- [[systems/operating-systems/kernels-and-processes/components|Components of an OS]]
- [[systems/operating-systems/kernels-and-processes/1-introductions|What Is an Operating System?]]
- [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|The Kernel Abstraction]]
- [[systems/research/os-and-virtualization/unix-timesharing-system|The Unix Timesharing System]]
- [[systems/research/os-and-virtualization/xen|Xen and the Art of Virtualization]]
- [[systems/research/os-and-virtualization/barrelfish|The Multikernel]]
