---
title: Systems Security
category: Security
tags:
  - access-control
date: 2026-12-15
updated: 2026-12-22
status: evergreen
description: "Start from what worries you, such as a program you don't trust, a bug in your own code, strangers on the same processor or an intruder already inside, and find the note on the Linux defence against it and what still gets past."
authors:
  - elimelt
  - claude-opus-5-5
---

Start from what worries you. Most of these eight notes take one defence that Linux or its compilers offer, show what it stops, and then what still gets past it.

| What worries you | Where to go |
| --- | --- |
| Something was refused, and I can't tell by what | [Part 1, the overview](/systems/security/overview), has five suspects for one refused `cat`, and the commands that tell them apart |
| My server runs as root only to open port 80 | [Part 2, identity and capabilities](/systems/security/identity-and-capabilities), gives it that one right, and checks who else ends up with it |
| I run containers. How far does root in one of them reach? | [Part 3, namespaces](/systems/security/namespaces-and-containers), shows why Docker's root is usually the host's, and what no container has to itself. For code from strangers, compare [stronger walls](/systems/kubernetes/vms-and-sandboxes) |
| A program should make only the system calls it needs | [Part 4, seccomp](/systems/security/seccomp), has you mend a filter, and shows why no filter can judge a file name |
| I'm about to start a program I only half trust | [Part 5, Landlock and the security modules](/systems/security/lsm-and-landlock), confines it to a few folders, without root or a container |
| My own C code may have an overflow | [Part 6, memory corruption](/systems/security/memory-safety-mitigations), maps which bad writes each compiler flag notices, and when |
| Strangers run code on my processor | [Part 7, speculative execution](/systems/security/speculative-execution), reads a secret past a correct bounds check, then explains the fixes and how to read the kernel's report on them |
| If someone got in, would I know? | [Part 8, runtime monitoring](/systems/security/runtime-monitoring), shows which sensors see a file being opened, which can be fooled, and what an empty log is worth |

If you want all eight, begin with part 1. Take 2 before 3, which asks over what a capability counts, and 5 before 8, whose best sensor sits where the security modules do. Parts 4, 6 and 7 stand alone. The sensors in part 8 are [eBPF programs](/systems/operating-systems/ebpf/index), which have six notes of their own.
