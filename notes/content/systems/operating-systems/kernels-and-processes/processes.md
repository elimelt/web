---
title: Processes
aliases:
  - operating-systems/lecture-notes/processes
  - systems/operating-systems/lecture-notes/processes
category: Operating Systems
tags:
  - processes
  - address-space
  - cpu-state
  - pid-namespace
date: 2024-01-13
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: What a process consists of (an address space, CPU state and OS resources), how its address space is laid out, and how Linux assigns and reuses process IDs.
sources:
  - title: Operating systems course lecture notes
    type: lecture
  - title: pid_namespaces(7), Linux man-pages
    url: https://man7.org/linux/man-pages/man7/pid_namespaces.7.html
    type: documentation
---

A process is the operating system's abstraction of a program in execution. In the simplest case it consists of one address space and a single thread of execution.

Running the same program twice creates two processes that execute the same code in separate address spaces.

## What's in a process

A process consists of at least:

- an address space, containing the code (instructions) and data of the running program
- at least one CPU state, consisting of the instruction pointer (EIP on 32-bit x86, RIP on x86-64), the stack pointer (ESP, RSP), and the other general-purpose registers
- a set of OS resources, such as open files, pipes and network connections, named through its [[systems/operating-systems/kernels-and-processes/handle-tables|handle table]]

Each thread has its own CPU state and stack and shares the rest ([[systems/operating-systems/concurrency/4-concurrency-and-threads|threads]]).

### Address space

A process's address space, idealized for 32-bit x86:

```text
+----------------------+ <- 0x7FFFFFFF (top of user space)
|        Stack         |
| (call frames, locals)|
+----------------------+ <- ESP
|          |           |
|          v           |
|                      |
|          ^           |
|          |           |
+----------------------+
|        Heap          |
|  (malloc, new)       |
+----------------------+
|        Data          |
| (globals: .data/.bss)|
+----------------------+
|        Code          | <- EIP
|   (text segment)     |
+----------------------+ 0x00000000
```

The stack grows down: push decrements ESP, pop increments it. Each call pushes a frame (return address, saved registers, locals) and each return pops one. The heap grows up as the program allocates.

In a real layout the top depends on the user/kernel split; the diagram assumes 2 GB/2 GB, but 32-bit Linux defaults to 3 GB/1 GB, ending user space at 0xBFFFFFFF. The lowest pages stay unmapped, so a null-pointer dereference faults. Shared libraries and mapped files sit between heap and stack.

A C program printing one address per region, on x86-64 Linux 6.18 (a cloud VM):

```text
code   main     0x55d0dc3f81f9
data   global   0x55d0dc3fb010
heap   malloc   0x55d115f6b2a0
lib    printf   0x7fa0bf260100
stack  local    0x7ffdccc8f65c
```

The order matches the diagram, with libc between heap and stack. A second run put `main` at `0x55d8b79fc1f9`, because address-space layout randomization (ASLR) moves each region on every `exec`.

## Process IDs

The kernel names each process by an integer process ID (PID). `fork` returns the child's PID to the parent and 0 to the child. `kill` and `waitpid` take a PID.

A PID is unique only among existing processes, including exited children not yet collected by `wait`. Linux assigns PIDs in increasing order up to `pid_max` (32768 by default), then wraps to 300, so a stale PID can name a different process.

In the traditional model the PID namespace is global to the OS. Linux [PID namespaces](https://man7.org/linux/man-pages/man7/pid_namespaces.7.html), used by containers, nest. The first process in a new namespace is PID 1 there, and it also has a PID in each ancestor namespace.

## Related notes

- [[systems/operating-systems/kernels-and-processes/kernel-abstraction|kernel abstractions]]
- [[systems/operating-systems/kernels-and-processes/handle-tables|handle tables]]
- [[systems/operating-systems/concurrency/4-concurrency-and-threads|concurrency and threads]]
- [[systems/operating-systems/kernels-and-processes/3-the-programming-interface|the programming interface]]
