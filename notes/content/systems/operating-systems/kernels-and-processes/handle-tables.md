---
title: Handle Tables
aliases:
  - operating-systems/lecture-notes/handle-tables
  - systems/operating-systems/lecture-notes/handle-tables
category: Operating Systems
tags:
  - handle-tables
  - file-descriptors
  - process control block
  - address-space
  - page-tables
  - context-switch
  - scheduling
  - fork-exec
date: 2024-01-17
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: How the kernel keeps a process's state in its process control block and names its open files through a per-process handle table, in xv6, Linux and Windows, and what fork, exec, vfork and copy-on-write do to both.
sources:
  - title: xv6 struct proc (proc.h) and file table (file.c)
    url: https://github.com/mit-pdos/xv6-public/blob/master/proc.h
    type: code
  - title: Linux task_struct definition (include/linux/sched.h)
    url: https://elixir.bootlin.com/linux/latest/source/include/linux/sched.h
    type: docs
  - title: vfork(2), Linux manual page
    url: https://man7.org/linux/man-pages/man2/vfork.2.html
    type: docs
  - title: Operating systems course lecture notes
    type: lecture
---

Why does the first `open` in a program started from a shell return 3? The program starts with descriptors 0, 1 and 2 (stdin, stdout, stderr) already open, and `open` returns the lowest free slot in the process's table of open files.

That table is a handle table. A **handle** is a process-local identifier through which user code names a kernel object, and the process's handle table maps each handle to its object. In UNIX the handles are file descriptors, small integers that index the table.

The rest of a process's state, while the process is not running, is kept in its **process control block** (PCB), and each PCB leads to its process's handle table.

## Process control block

The kernel keeps one PCB per process and finds it by PID. The lecture calls the structure `proc`, as does xv6, whose [`struct proc`](https://github.com/mit-pdos/xv6-public/blob/master/proc.h) has 13 fields, among them the PID, the parent's `proc`, the scheduling state, the page table, saved registers, and the open-file array. The Linux equivalent, [`task_struct`](https://elixir.bootlin.com/linux/latest/source/include/linux/sched.h), has over 95 fields by the lecture's count.

### proc and CPU state

A **context switch** saves the running process's CPU state (general-purpose registers, instruction pointer, stack pointer) into its PCB, then loads the next process's saved state and switches to its page table, on x86 by loading its address into CR3. Choosing which process runs next is called **scheduling**.

In the lecture's model the kernel has no process of its own and is only a block of code. The CPU always executes in the context of some process, in user or kernel mode, and a system call runs kernel code in the caller's context ([[systems/operating-systems/kernels-and-processes/kernel-abstraction|kernel abstraction]]). Linux also runs kernel threads, such as `kthreadd`, which are scheduled like processes but have no user address space.

### State queues

The OS keeps a queue of `proc`s for each state a process can be in (`WAITING`, `READY`, and so on). There can be many wait queues, one for each kind of wait: a particular device, a timer, a message.

Each transition of the process state machine moves the proc between queues:

```mermaid
stateDiagram-v2
    [*] --> READY: fork places child on ready queue
    READY --> RUNNING: scheduler dispatches, context switch in
    RUNNING --> READY: preempted, context switch out
    RUNNING --> WAITING: blocks on device, timer, or message
    WAITING --> READY: awaited event occurs
    RUNNING --> ZOMBIE: exit
    ZOMBIE --> [*]: parent calls wait
```

An exited process keeps its PCB, with the exit status, until the parent collects it with `wait` ([[systems/operating-systems/kernels-and-processes/3-the-programming-interface|the programming interface]]). A `proc` is a plain data structure, dynamically allocated in OS memory. Existing processes create new ones; the creator is the parent and the created process the child.

## Handle tables

The kernel translates a handle through the calling process's own table on every system call. A process can therefore reach only objects in its own table, and an unused index fails (`EBADF` for a file descriptor).

In xv6, each `proc` has a local table, `ofile[16]`, of pointers into one global table, `ftable`, of 100 `struct file` entries. A global entry holds a reference count, the access mode, the file offset, and a pointer to the inode or pipe. `open` claims a free global entry, stores its address in the lowest free local slot, and returns that slot's index.

The offset lives in the global entry, so descriptors that point to the same entry share one offset. Two separate `open` calls on a file create two entries with independent offsets. Linux has the same layout with dynamically allocated entries, which [open(2)](https://man7.org/linux/man-pages/man2/open.2.html) calls *open file descriptions*.

Windows uses one per-process handle table for every object type. Each entry points to an object managed by the [[systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts|object manager]] and records the access rights granted when the handle was opened. Handles that kernel code creates with `OBJ_KERNEL_HANDLE` go into a separate kernel handle table and [cannot be used from user mode](https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/object-handles).

## Creating processes

[`fork`](https://man7.org/linux/man-pages/man2/fork.2.html) clones the calling process and returns twice: the child's PID in the parent and 0 in the child. `exec` keeps the process and replaces its program: it overwrites the address space with a new program, initializes the registers and arguments, and jumps to the entry point. `exec` does not create a new process, and on success it does not return.

`fork` copies the handle table, so each copied descriptor points to the same open file description. If the parent opens a file as descriptor 3 and forks, and the child writes 6 bytes to it, the parent's next write starts at offset 6. `exec` keeps the table, minus descriptors marked close-on-exec. A shell's child redirects descriptors 0 to 2 with `dup2`, then execs the program, which inherits them.

### Making creation faster

`fork` copies the whole address space, which is unnecessary work when the child immediately calls `exec`. `vfork` and copy-on-write each avoid most of that copying.

[`vfork`](https://man7.org/linux/man-pages/man2/vfork.2.html) is the older approach. The child runs on the parent's page table, and the parent is suspended until the child calls `exec` or `_exit`. The child must not modify memory or return from the calling function, and nothing enforces this. POSIX.1-2008 removed `vfork`, but glibc's `posix_spawn` on Linux still creates its child with `clone(CLONE_VM | CLONE_VFORK)`.

Copy-on-write is the modern approach. The child gets its own page table, but every entry for a private page maps the parent's frame, and both mappings are marked read-only. The first write to such a page [[systems/operating-systems/memory/page-faults|faults]], and the OS copies only that page and makes it writable. Pages that neither process writes are never copied, though their page-table entries still are.

## Related notes

- [[systems/operating-systems/kernels-and-processes/processes|processes]]
- [[systems/operating-systems/kernels-and-processes/3-the-programming-interface|the programming interface]]
- [[systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts|Windows objects, handles, and reference counts]]
- [[systems/operating-systems/memory/page-faults|page faults]]
- [[systems/operating-systems/memory/windows-memory-management|Windows Memory Management]]
