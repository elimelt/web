---
title: The Unix Timesharing System
aliases:
  - systems-research/unix-timesharing-system
  - systems/research/unix-timesharing-system
category: Systems Research
tags:
  - unix
  - systems
  - operating systems
  - paper-notes
  - file-systems
date: 2025-01-16
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Paper and lecture notes on Ritchie and Thompson's 1974 Unix paper, covering the i-node file system, devices as special files, and the fork, exec and pipe process model.
sources:
  - title: The UNIX Time-Sharing System (Ritchie and Thompson, CACM 1974)
    url: https://people.eecs.berkeley.edu/~brewer/cs262/unix.pdf
    type: paper
---

[The UNIX Time-Sharing System](https://people.eecs.berkeley.edu/~brewer/cs262/unix.pdf) (Ritchie and Thompson, CACM 1974) describes Unix as it ran on a PDP-11/45: a hierarchical file system in which directories and devices are also files, a kernel that buffers block I/O, and a process model of a few system calls on which the Shell, I/O redirection and pipes are built. These notes, taken while reading the paper alongside lecture, record the mechanics and do not evaluate the design.

## Citation

- [The UNIX Time-Sharing System](https://people.eecs.berkeley.edu/~brewer/cs262/unix.pdf), Ritchie and Thompson, Communications of the ACM 17(7), 1974.

## Problem

The paper does not state a specific problem; the authors write that Unix "was not designed to meet any predefined objectives." They had worked on Multics and acknowledge its influence. Three considerations shaped the system: it was built by programmers for their own use, the small machine forced economy, and Unix was developed on itself. The result the authors emphasize is simplicity.

## File system

The [[systems/operating-systems/storage-and-file-systems/file-systems|file system]] is a tree. A directory is a file that unprivileged programs cannot write, and each entry holds only a name and an **i-number**, an index into the **i-list**, a table of **i-nodes**. The i-node holds the rest: owner, protection bits, size, link count and block addresses. Since names live in directories, a file can have several names (links) of equal status; it is freed when its link count reaches zero. Path lookup walks the tree one component at a time from the root (or the current directory) and does not distinguish file types.

Each i-node has room for eight block addresses, and blocks are 512 bytes. A small file stores them directly, so it holds at most $8 \times 512 = 4096$ bytes. In a large file, each address points to an indirect block of 256 addresses, giving a maximum of $8 \times 256 \times 512 = 2^{20}$ bytes (1 MiB).

**Mount** replaces an existing ordinary file with the root of a file system on another device. The kernel keeps a table of (i-number, device) pairs; when lookup reaches one, it substitutes i-number 1, the root directory of every file system, on the mounted device.

**Buffering** is in the kernel and invisible to programs. A `write` updates a buffered copy of the block, queues it for output and returns before the disk I/O completes; a `read` goes to disk only on a buffer miss. The file system imposes no record structure and has no user-visible locks.

## Special files

Each I/O device is a **special file** with an entry in `/dev`. Special files are read and written with the same calls as ordinary files, can be named wherever a file name is expected, and use the same protection bits. The 1974 paper does not yet split them into the block devices (disks and tapes, served through the buffer cache) and character devices of later Unix versions, which the lecture used.

## Processes

An **image** is the state of a pseudo-computer: core image, registers, open files, current directory. A **process** is the execution of an image. The text segment is write-protected, and one copy is shared by all processes running the same program; data and stack are private.

- `fork` splits a process into parent and child, with independent copies of the core image and shared open files.
- `execute(file, args...)` replaces the code and data of the caller with the program in `file`, keeping its open files.
- `wait` suspends the caller until a child terminates; `exit` terminates the caller.

The **Shell** is an ordinary program built from these calls. For each command it forks; the child executes the command while the parent waits, unless the line ends in `&`. Before executing, the child can rearrange its open files: in `ls >there`, file descriptor 1 (standard output) refers to `there`, and `<` does the same for standard input. Since open files survive `execute`, `ls` is unaware of the redirection.

A **pipe**, created by `pipe()`, is a channel between processes accessed through file descriptors; a read waits until another process writes. The Shell connects commands with `|`, so `ls | pr -2 | opr` runs three processes at once, each reading the output of the one before. A program such as `pr` that copies standard input to standard output with some processing is a **filter**. [[systems/operating-systems/kernels-and-processes/processes|Processes]] covers the same calls in a modern kernel.

## Sources

- [The UNIX Time-Sharing System](https://people.eecs.berkeley.edu/~brewer/cs262/unix.pdf), Ritchie and Thompson, CACM 1974.

## Related notes

- [[systems/research/os-and-virtualization/exokernel|Exokernel]]
- [[systems/research/os-and-virtualization/xen|Xen and the Art of Virtualization]]
- [[systems/operating-systems/storage-and-file-systems/file-systems|File Systems]]
- [[systems/operating-systems/storage-and-file-systems/13-files-and-directories|Files and Directories]]
- [[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|I/O Systems and Secondary Storage]]
