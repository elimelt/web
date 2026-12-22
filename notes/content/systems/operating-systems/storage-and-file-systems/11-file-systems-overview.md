---
title: File Systems, Introduction and Overview
aliases:
  - operating-systems/v4-persistent-storage/11-file-systems-overview
  - systems/operating-systems/v4-persistent-storage/11-file-systems-overview
category: Operating Systems
tags:
  - file systems
  - nonvolatile storage
  - metadata
  - executable files
  - file streams
  - hard links
date: 2024-01-08
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 11 of OSPP on what a file system must provide and the properties of the nonvolatile storage beneath it, followed by files, directories, links, volumes and the file system API.
sources:
  - title: "Operating Systems: Principles and Practice (2nd ed.), Anderson and Dahlin, chapter 11"
    url: https://ospp.cs.washington.edu/
    type: textbook
  - title: "Linux man-pages"
    url: https://man7.org/linux/man-pages/
    type: documentation
---

A file system is an operating system abstraction that provides persistent, named data. Persistent data survives crashes and power loss until it is deleted. Named data is found by a human-readable path rather than by a device address. A file system is expected to provide these properties at once.

- **Reliability**: data survives crashes and partial hardware failures.
- **Large capacity and low cost**
- **High performance**
- **Named data**
- **Controlled sharing**: the owner of a file decides who may read or modify it.

These goals conflict, since reliability requires extra writes and the cheapest high-capacity devices are the slowest.

Chapter 11 of [Operating Systems: Principles and Practice](https://ospp.cs.washington.edu/) (OSPP) introduces the abstraction, and [[systems/operating-systems/storage-and-file-systems/13-files-and-directories|files and directories]] treats its implementation.

## Nonvolatile Storage

Unlike DRAM, nonvolatile storage is persistent, and it generally has a lower cost per byte and a higher capacity. It is also slower. A random access on a magnetic disk takes about 5 to 10 ms, compared with roughly 100 ns for DRAM, a difference of about 5 orders of magnitude. A flash read takes tens of microseconds, 2 to 3 orders more than DRAM.

Nor do these devices allow access to individual words. Data is read and written in fixed-size blocks, 512-byte or 4096-byte sectors on a disk and pages of a few kilobytes on flash. File systems are therefore designed to transfer whole blocks and to minimize the number of device accesses.

## The File System Abstraction

A **file** is a named collection of data in a file system. It consists of the data itself plus metadata describing it (size, owner, permissions, timestamps, and where the data lives on disk).

Files can be *executable*. On Linux, [`execve(2)`](https://man7.org/linux/man-pages/man2/execve.2.html) requires the execute permission bit and reads the first bytes of the file to decide how to run it. An ELF binary begins with the magic number `0x7F 'E' 'L' 'F'`. A script begins with a shebang (`#!`) and an interpreter path, and the kernel runs that interpreter on the script.

A traditional file is a single logical stream of bytes. Apple's HFS+ and Microsoft's NTFS support multiple streams (forks) per file. The stream is chosen when the file is opened, and reads and writes then apply to it. NTFS names the stream in the path, as in `notes.txt:summary` ([Microsoft](https://learn.microsoft.com/en-us/windows/win32/fileio/file-streams)).

A **directory** is a file that maps names to files or to other directories. The hierarchy starts at the **root directory** (`/` on Unix), and a **path** such as `/home/a/notes.txt` names a file by the directories leading to it. An **absolute path** starts at the root, and a **relative path** starts at the process's **current working directory**. A user's **home directory** holds that user's own files.

### Links

The mapping between a name and a file is a **hard link**. A file can have several, none of them privileged. The file system keeps a link count in the file's metadata. [`unlink(2)`](https://man7.org/linux/man-pages/man2/unlink.2.html) removes one name, and the file is freed when the count reaches zero and no process has it open.

Multiple hard links to one file turn the file system's tree into a directed acyclic graph. Linux keeps the graph acyclic, apart from the `.` and `..` entries, by refusing hard links to directories ([`link(2)`](https://man7.org/linux/man-pages/man2/link.2.html) fails with `EPERM`).

A **symbolic link** maps a name to another file name instead of to the file itself, and opening it restarts name resolution at the stored path. A hard link records a file number that is meaningful only within one volume, so it cannot cross volumes. A symbolic link stores a path, so it can cross volumes, and it dangles if that name is removed.

On ext4, `ls -li` shows the file number (inode) in the first column and the link count in the third:

```console
$ echo hello > notes.txt
$ ln notes.txt shared.txt
$ ln -s notes.txt link.txt
$ ls -li
total 8
1058998 lrwxrwxrwx 1 root root 9 Dec  1 19:25 link.txt -> notes.txt
1058997 -rw-r--r-- 2 root root 6 Dec  1 19:25 notes.txt
1058997 -rw-r--r-- 2 root root 6 Dec  1 19:25 shared.txt
$ rm notes.txt
$ cat shared.txt
hello
$ cat link.txt
cat: link.txt: No such file or directory
```

Removing `notes.txt` drops the shared inode's link count to 1. The symbolic link has its own inode, and it now dangles.

```mermaid
flowchart LR
    subgraph HL[Hard links]
        A[Name: /home/a/notes.txt]
        B[Name: /home/b/shared.txt]
    end
    F[(File data + metadata)]
    A --> F
    B --> F
    subgraph SL[Symlink]
        S[Name: /home/c/link.txt]
    end
    S -.->|stores the path| A
```

Windows **shortcuts**, ordinary `.lnk` files that the shell follows, provide a similar feature above the file system. So do macOS **aliases**, which behave like symbolic links but still resolve after the target is moved.

### Volumes

A **volume** is a collection of physical storage resources forming one logical storage device. In the simplest case a volume is a single disk. A disk can also be partitioned into multiple volumes, and a single volume can span multiple disks.

Each volume holds its own file system. Unix **mounts** a volume on a directory of an already mounted file system ([`mount(2)`](https://man7.org/linux/man-pages/man2/mount.2.html)), and paths beneath that directory resolve into the new volume. Windows usually gives each volume a drive letter such as `C:`.

## The API

Names are created and removed with `create` (on Unix, `open` with `O_CREAT`), `link`, `unlink`, `mkdir` and `rmdir`. To access data, `open` resolves the path and checks permissions once, returning a file descriptor. `read`, `write` and `seek` act on the descriptor at its current offset, and `close` releases it.

A `write` normally returns once the data is in the kernel's block cache. [`fsync(2)`](https://man7.org/linux/man-pages/man2/fsync.2.html) blocks until the data and metadata are on stable storage.

Beneath these calls, the file system maps names and offsets to blocks, the block cache holds and prefetches blocks, and device drivers move them to and from the hardware. [[systems/operating-systems/storage-and-file-systems/file-systems#The programming interface|File systems]] compares the Unix and Windows calls.

## Related notes

- [[systems/research/os-and-virtualization/unix-timesharing-system|The Unix Timesharing System]]
- [[systems/operating-systems/storage-and-file-systems/13-files-and-directories|files and directories]]
- [[systems/operating-systems/storage-and-file-systems/file-systems|file systems (lecture notes)]]
- [[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|secondary storage]]
