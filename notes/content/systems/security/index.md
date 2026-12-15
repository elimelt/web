---
title: Systems Security
category: Systems
tags:
  - security
  - operating systems
  - linux
  - kernel
date: 2026-12-15
status: evergreen
description: An eight-part series on the security mechanisms of a Linux system, from the reference monitor and threat models to identity and capabilities, namespaces, seccomp, Linux Security Modules and Landlock, memory-corruption mitigations, speculative-execution side channels, and the blind spots of runtime monitoring, with experiments on Linux 6.18.
authors:
  - elimelt
sources:
  - title: "Anderson (1972), Computer Security Technology Planning Study, ESD-TR-73-51"
    url: https://csrc.nist.gov/files/pubs/conference/1998/10/08/proceedings-of-the-21st-nissc-1998/final/docs/early-cs-papers/ande72.pdf
    type: report
  - title: "Saltzer and Schroeder (1975), The Protection of Information in Computer Systems, Proceedings of the IEEE"
    url: https://www.cs.virginia.edu/~evans/cs551/saltzer/
    type: paper
---

Systems security studies how an operating system and the hardware beneath it enforce a policy about which principals may perform which operations on which objects, and how that enforcement fails. On Linux the enforcement is split across several mechanisms that run at different points of a system call: a seccomp filter at syscall entry, discretionary access control and capabilities during path resolution and permission checks, namespaces that change what names and capabilities refer to, and Linux Security Modules at roughly 270 hooks inside the kernel. Below the kernel's checks sit properties of the machine itself: whether memory errors in a program can be turned into control of it, and whether the processor's speculative execution leaks data across those checks.

Each mechanism exists because an earlier one could not express some policy or could be bypassed, and each has a cost in latency, in what it can observe, and in what it leaves outside its reach. The parts follow that chain from the abstract model down to the hardware. Every part has an interactive figure that either runs the real mechanism (a classic BPF interpreter over Docker's seccomp filter, the kernel's capability and Landlock rules) or replays measurements, and every figure is tested against results recorded on Linux 6.18.44 in a 4-vCPU Firecracker virtual machine on an Intel Xeon (family 6, model 207) at 2.1 GHz. That machine had no `/dev/kvm`, no kprobes and no BPF trampolines, so BPF LSM programs and sleepable tracepoints could not be loaded; the parts say where this limits a measurement.

## Series

1. [[systems/security/overview|Overview]]: the reference monitor and its three requirements, the access matrix, threat models and the trusted computing base, Saltzer and Schroeder's design principles as they appear in Linux, and the order in which the kernel's checks run for one `openat` call.
2. [[systems/security/identity-and-capabilities|Identity, permissions and capabilities]]: real, effective and saved user IDs, permission bits and ACLs, the split of root's privilege into capabilities, the five capability sets and how `execve` transforms them, set-user-ID programs, `no_new_privs`, and the confused deputy.
3. [[systems/security/namespaces-and-containers|Namespaces and containers]]: the eight namespace types, user namespaces as the owners of capabilities, how `cap_capable` walks the namespace tree, ID mapping and file access, measured creation cost per namespace type, and why a shared kernel bounds what a container can isolate.
4. [[systems/security/seccomp|Seccomp]]: strict mode, BPF filters over `struct seccomp_data`, actions and their precedence, the action cache, user notification, measured cost per filter, per instruction and per notification, and why a filter cannot inspect pointer arguments.
5. [[systems/security/lsm-and-landlock|Linux Security Modules and Landlock]]: the hook framework and its placement rules, SELinux type enforcement and AppArmor path profiles, stacking, the BPF LSM, Landlock's unprivileged layered rulesets, and the measured cost of Landlock's path walk.
6. [[systems/security/memory-safety-mitigations|Memory corruption and its mitigations]]: stack and heap corruption, return-oriented programming, stack canaries, non-executable memory, ASLR and its measured entropy per region, control-flow integrity, shadow stacks, and the kernel's own hardening.
7. [[systems/security/speculative-execution|Speculative execution and side channels]]: cache timing with Flush+Reload, Spectre variant 1 reproduced on the test machine, LFENCE and index masking as fixes, Meltdown and page-table isolation, Spectre variant 2 and its mitigations, and what the kernel reports.
8. [[systems/security/runtime-monitoring|Runtime monitoring and its blind spots]]: audit, ptrace, tracepoints, kprobes and LSM hooks as observation points, the time-of-check-to-time-of-use race on system call arguments measured against a BPF sensor, reads that fail on non-present pages, event loss, and the semantic gap in virtual machine introspection.

The [[systems/operating-systems/ebpf/index|eBPF series]] covers the BPF machinery that seccomp, the BPF LSM and most runtime sensors are built on, including who may load BPF programs and how the verifier was hardened against speculative execution.
