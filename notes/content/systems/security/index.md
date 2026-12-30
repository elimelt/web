---
title: Systems Security
category: Security
tags:
  - access-control
date: 2026-12-15
updated: 2026-12-22
status: evergreen
description: "Notes on Linux security: permissions and capabilities, namespaces, seccomp, Landlock, memory corruption, speculative execution and runtime monitoring, with a table that maps common problems to notes."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover the mechanisms that Linux, its compilers and the processor use to limit what a hostile or compromised program can do.

## The eight parts

<<<<<<< HEAD
Part 3 builds on the capabilities in part 2, and part 8 on the security modules in part 5. Parts 4, 6 and 7 can be read on their own.

1. [Overview](/systems/security/overview): the five checks on opening a file, how to tell which one refused, and the confused deputy.
2. [Identity, permissions and capabilities](/systems/security/identity-and-capabilities): permission bits, how `execve` computes capabilities, set-user-ID programs and `no_new_privs`.
3. [Namespaces and containers](/systems/security/namespaces-and-containers): what root in a container may do, ID maps, and what a container shares with its host.
4. [Seccomp](/systems/security/seccomp): what a system call filter can check, why it can't check file names, and its overhead.
5. [Landlock and the security modules](/systems/security/lsm-and-landlock): how a process restricts its own access without root, and how SELinux and AppArmor differ.
6. [Memory corruption](/systems/security/memory-safety-mitigations): which overflows compiler flags and Rust detect, and what defeats canaries and ASLR.
7. [Speculative execution](/systems/security/speculative-execution): how data can leak past a correct check, what mitigations cost, and the kernel's vulnerability report.
8. [Runtime monitoring](/systems/security/runtime-monitoring): which [eBPF](/systems/operating-systems/ebpf) sensors log a file open, and how events are missed or misnamed.

## Common problems

| Problem | Cause or approach | Note |
| --- | --- | --- |
| An operation is refused, and the error doesn't say by which check | Compare `stat`, `/proc/PID/status` and a world-readable file | [Overview](/systems/security/overview#checks-on-the-open-path) |
| A server runs as root only to open port 80 | `CAP_NET_BIND_SERVICE` or an already open socket is enough | [Identity and capabilities](/systems/security/identity-and-capabilities) |
| Root in a container may be able to affect the host | By default Docker's root is the host's user 0, with fewer capabilities | [Namespaces and containers](/systems/security/namespaces-and-containers) |
| Containers have to run untrusted code | A sandboxed runtime or a virtual machine puts another kernel between the container and the host's | [Sandboxes and virtual machines](/systems/kubernetes/vms-and-sandboxes) |
| Untrusted code runs on the same processor | The kernel reports its mitigation for each known attack | [Speculative execution](/systems/security/speculative-execution) |
| An intrusion may go unnoticed | An empty log is evidence only if the sensor covers every way to open a file and lost no events | [Runtime monitoring](/systems/security/runtime-monitoring) |
=======
If you want all eight, begin with part 1. Take 2 before 3, which asks over what a capability counts, and 5 before 8, whose best sensor sits where the security modules do. Parts 4, 6 and 7 stand alone. The sensors in part 8 are [eBPF programs](/systems/operating-systems/ebpf), which have six notes of their own.

The series on [[systems/security/red-and-blue/index|red and blue teaming]] covers attacks on services, accounts and networks, and how defenders prevent, detect and respond to them.
>>>>>>> origin/main
