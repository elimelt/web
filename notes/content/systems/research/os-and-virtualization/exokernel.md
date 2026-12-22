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
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on the exokernel paper, which keeps resource protection in the kernel and moves resource management, with abstractions such as virtual memory and file systems, into application-level library operating systems."
sources:
  - title: "Exokernel: An Operating System Architecture for Application-Level Resource Management (SOSP 1995)"
    url: https://dl.acm.org/doi/10.1145/224057.224076
    type: paper
---

Databases emulate record storage on top of a file system (Stonebraker). Garbage collectors and distributed shared memory run slowly on costly VM primitives (Appel and Li). The [exokernel](https://dl.acm.org/doi/10.1145/224057.224076) paper (Engler, Kaashoek and O'Toole, SOSP 1995) cites both cases as the cost of kernels that fix abstractions.

A monolithic kernel fixes the interfaces and implementations of abstractions like virtual memory and the file system. An application cannot specialize them and uses one general implementation, which favors generality over performance for any specific workload.

The exokernel architecture keeps only resource protection in the kernel, whose job reduces to multiplexing hardware resources securely. Resource management, meaning the VM policy, file system or network stack, moves to application level.

## Library operating systems

An application links against a library operating system (library OS) that implements those abstractions, and it can replace or specialize the library OS. Library OSes are untrusted by the kernel, so an error in one affects only the applications that use it.

The kernel interface should sit as close to the hardware as possible. Applications allocate specific resources, such as a particular physical page, by their physical names, and are told when a resource is taken away.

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

A **secure binding** decouples authorization from use. The kernel checks permission once, when the library OS binds to a resource, and each later access needs only a cheap check. Aegis, the paper's exokernel, implements them with hardware, with a software cache and with downloaded code.

- **Hardware mechanisms.** A TLB entry is a binding from a virtual page to a physical page. Physical pages are protected by self-authenticating capabilities, and the kernel requires the capability before it installs a mapping.
- **Software caching.** Aegis keeps a 4096-entry software TLB (STLB) of bindings that do not fit in the hardware TLB.
- **Downloading code.** Applications download packet filters into the kernel, which runs them on each incoming packet to find its owner. Their execution time is bounded. Linux eBPF follows the same idea.

We can follow a TLB miss on Aegis through these mechanisms.

1. Aegis checks the STLB. A hit costs 18 instructions, one to two microseconds, and the entry is installed directly.
2. Otherwise Aegis forwards the fault to the library OS, which looks up the address in its own page table and raises a segmentation fault if the access is invalid.
3. For a valid access, the library OS passes Aegis the TLB entry and the capability for the physical page. Aegis checks the capability against the requested rights and installs the mapping.

The page table format belongs to the library OS, and Aegis only checks ownership.

Revocation is **visible**, meaning that the kernel asks the library OS to release a resource and the library OS chooses which instance, such as which physical page, to give up. If it does not comply in time, the **abort protocol** breaks its bindings by force. It records the loss in a repossession vector so the library OS can repair its mappings.

## Why this helps

General-purpose abstractions hide resources so thoroughly that applications cannot manage them. Operations such as a page fault or an IPC pass through kernel code written for every possible caller, while a library OS implements only the cases its application needs.

A kernel with few functions can also optimize them aggressively and offers fewer opportunities for defects. It gains new functionality through library OSes instead of kernel changes.

## Measurements on DECstations

The authors built Aegis and ExOS, a library OS, on MIPS DECstations. They compared them with Ultrix 4.2, a mature monolithic Unix, on the same machines.

Aegis primitives ran 10 to 100 times faster than the corresponding Ultrix operations. Exception dispatch was five times faster than the best previously reported implementation. ExOS virtual memory and IPC ran 5 to 40 times faster than Ultrix; a pipe round trip took 14.2 µs, compared with 199 µs. ExOS was slower, however, at changing the protection of 100 pages at once.

## Assumptions and limits

Compatibility work moves into user space, where each library OS maintainer becomes responsible for problems the kernel previously solved once. That is likely to reduce reliability. Third-party library OSes are difficult to trust. Unless standards for user-space OS components are both developed and widely adopted, fragmentation is a significant risk. Porting is also harder, since every library OS an application uses must be ported to the new exokernel.

Isolating library OSes is simple for private resources. A disk shared by several applications needs protected metadata, which the 1995 paper leaves open. In the follow-up system Xok ([Kaashoek et al., SOSP 1997](https://pdos.csail.mit.edu/papers/exo-sosp97/exo-sosp97.html)), each library file system supplies deterministic functions that tell the kernel which blocks its metadata owns. The kernel can then check updates without knowing the format.

## Open questions

- Why were exokernels never adopted? I found the paper's argument fully convincing.
- Can the approach be applied to modern workloads, particularly in datacenters?
- How can malicious or destructive library OSes be prevented?

## Sources

- [Exokernel: An Operating System Architecture for Application-Level Resource Management](https://dl.acm.org/doi/10.1145/224057.224076), Engler, Kaashoek, and O'Toole, SOSP 1995.
- [Application Performance and Flexibility on Exokernel Systems](https://pdos.csail.mit.edu/papers/exo-sosp97/exo-sosp97.html)

## Related notes

- [[systems/operating-systems/kernels-and-processes/components|Components of an OS]]
- [[systems/operating-systems/kernels-and-processes/1-introductions|What Is an Operating System?]]
- [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|The Kernel Abstraction]]
- [[systems/research/os-and-virtualization/unix-timesharing-system|The Unix Timesharing System]]
- [[systems/research/os-and-virtualization/xen|Xen and the Art of Virtualization]]
- [[systems/research/os-and-virtualization/barrelfish|The Multikernel]]
