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

Part 1 is the introduction. Part 3 builds on the capabilities in part 2, and part 8 on the security modules in part 5. Parts 4, 6 and 7 can be read on their own.

1. [Overview](/systems/security/overview): the five checks on opening a file, access control lists, capabilities and the confused deputy.
2. [Identity, permissions and capabilities](/systems/security/identity-and-capabilities): permission bits, how `execve` computes capabilities, set-user-ID programs and `no_new_privs`.
3. [Namespaces and containers](/systems/security/namespaces-and-containers): user namespaces, ID maps, and the resources that a container shares with its host.
4. [Seccomp](/systems/security/seccomp): system call filters, and why they can't decide by file name.
5. [Landlock and the security modules](/systems/security/lsm-and-landlock): confining a program to a few folders without root or a container.
6. [Memory corruption](/systems/security/memory-safety-mitigations): which out-of-bounds writes each compiler flag detects, and when.
7. [Speculative execution](/systems/security/speculative-execution): how data can leak past a correct check, what each fix costs, and the kernel's report on its mitigations.
8. [Runtime monitoring](/systems/security/runtime-monitoring): which sensors record that a file was opened, and how events are missed or misnamed.

The sensors in part 8 are [eBPF programs](/systems/operating-systems/ebpf), which have six notes of their own.

## Common problems

| Problem | Cause or approach | Note |
| --- | --- | --- |
| An operation is refused, and the error doesn't say by which check | Compare `stat`, `/proc/PID/status` and a file that every user may read | [Overview](/systems/security/overview#checks-on-the-open-path) |
| A server runs as root only to open port 80 | `CAP_NET_BIND_SERVICE` or an already open socket is enough | [Identity and capabilities](/systems/security/identity-and-capabilities) |
| Root in a container may be able to affect the host | Docker's root is by default the host's user 0, with fewer capabilities | [Namespaces and containers](/systems/security/namespaces-and-containers) |
| Containers have to run untrusted code | Containers share the host's kernel; a sandboxed runtime or a virtual machine puts another kernel in between | [Sandboxes and virtual machines](/systems/kubernetes/vms-and-sandboxes) |
| Untrusted code runs on the same processor | The kernel reports which attacks it is protected against | [Speculative execution](/systems/security/speculative-execution) |
| An intrusion may go unnoticed | An empty log proves little unless the sensor covers every way to open a file and lost no events | [Runtime monitoring](/systems/security/runtime-monitoring) |
