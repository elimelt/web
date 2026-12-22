---
title: Components of an OS
aliases:
  - operating-systems/lecture-notes/components
  - systems/operating-systems/lecture-notes/components
category: Operating Systems
tags:
  - process-operations
  - address-space
  - memory management
  - virtual-memory
  - page-tables
  - io
  - device-drivers
  - file systems
  - kernel-structure
date: 2024-01-13
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The services an operating system provides to programs, and how monolithic, layered and microkernel structures arrange those services and what each arrangement costs.
sources:
  - title: E. W. Dijkstra, "The Structure of the 'THE'-Multiprogramming System" (CACM, 1968)
    url: https://dl.acm.org/doi/10.1145/363095.363143
    type: paper
  - title: J. Liedtke, "On µ-Kernel Construction" (SOSP, 1995)
    url: https://dl.acm.org/doi/10.1145/224056.224075
    type: paper
  - title: H. Härtig et al., "The Performance of µ-Kernel-Based Systems" (SOSP, 1997)
    url: https://os.inf.tu-dresden.de/pubs/sosp97
    type: paper
  - title: M. Swift et al., "Improving the Reliability of Commodity Operating Systems" (SOSP, 2003)
    url: https://www.cs.rochester.edu/meetings/sosp2003/papers/p116-swift.pdf
    type: paper
  - title: Operating systems course lecture notes
    type: lecture
---

The services an operating system provides to programs cover processes, memory, I/O and files. They can share one kernel address space, sit in layers that each use only the layers below, or run as user-space servers around a small kernel. The structure decides how the services communicate and how far a fault in one of them spreads.

## Process operations

The OS provides operations to:

- create and delete a process (in Unix, `fork`, `exec`, `exit`, `kill`)
- suspend and resume a process (`SIGSTOP`, `SIGCONT`)
- clone a process (`fork`; Linux `clone` can also share memory with the copy)
- create child processes and wait for them to terminate (`wait`)
- communicate and synchronize between processes (pipes, signals, shared memory, semaphores)

To run `ls`, a shell calls `fork`, the child calls `exec` to become `ls`, and the parent calls `wait` until the child exits.

## Memory management

Main memory and the CPU registers are the only general-purpose storage the CPU can access directly, so a program and its data must be in memory to execute. Its contents are lost when power is removed.

The OS allocates memory for a process, deallocates it when the process terminates, maintains the mapping between virtual and physical memory through [[systems/operating-systems/memory/paging|page tables]], and decides how much physical memory each process gets.

## I/O

A large part of the kernel handles [[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|I/O]]. This part connects devices to the rest of the system and must present a uniform interface over widely varying hardware.

### Device drivers

Drivers are the routines that control a specific device type. They encapsulate the device's details, e.g. how to initialize it, how to request I/O, and how to handle its interrupts. SCSI drivers, Ethernet card drivers, and video card drivers are all examples. [Swift, Bershad and Levy (2003)](https://www.cs.rochester.edu/meetings/sosp2003/papers/p116-swift.pdf) counted over 35,000 distinct Windows XP drivers, which caused 85% of recently reported XP failures.

### File systems

The file system is an abstraction on top of the physical storage drivers. It provides the common per-file operations (open, close, read, write, seek) plus higher level operations on the file system itself:

- create and delete files and directories
- accounting and quotas
- backup and restore
- sometimes indexing, search, and file versioning

## Kernel structure

### Monolithic

```text
+----------------------+
|    User Programs     |
+----------------------+
|      Everything      |
|      Else in OS      |
+----------------------+
|     Device Driver/   |
|     hardware stuff   |
+----------------------+
```

All services reside in one kernel address space. A call from one module to another costs only a procedure call, which is the structure's main advantage. Linux and the BSDs are monolithic. Because every module can access every other module's data, the codebase is difficult to change, and a fault in any module, a driver included, can crash the system.

### Layering

Dijkstra's ["THE" multiprogramming system](https://www.cs.utexas.edu/users/EWD/transcriptions/EWD01xx/EWD196.html) structured the OS as levels. Each level hides one hardware resource behind an abstraction and uses only the services of the levels below it:

- Level 5: the operator (a person)
- Level 4: independent user programs
- Level 3: I/O stream buffering; maps peripherals to logical communication units
- Level 2: message interpreter; allocates the operator console to processes
- Level 1: segment controller; maps segments to pages of core and the drum backing store (virtual memory)
- Level 0: processor allocation; handles the clock interrupt and multiplexes the processor among processes

Dijkstra's group tested bottom-up, adding each level only after testing the one below.

Under strict layering, modules that depend on each other in both directions (a pager needs the disk driver, which needs memory for buffers) are hard to order, and a request incurs a crossing at each layer it passes through.

### Hardware abstraction layer

A HAL separates hardware-specific routines (interrupt controllers, timers, bus access) from the core OS, which makes the core portable and isolates hardware details from readers of the core code.

### Microkernels

A microkernel reduces the kernel to a minimum and moves everything else into user space. [Liedtke (1995)](https://dl.acm.org/doi/10.1145/224056.224075) states the test for what stays: a concept is tolerated inside the kernel only if moving it outside would prevent the implementation of the system's required functionality. Liedtke's L4 kernel provides address spaces, threads, and interprocess communication (IPC). Drivers, file systems, and networking run as user-space servers, and a driver receives its interrupts as IPC messages. Mach (CMU, mid-1980s) brought the design into wide use.

Isolation improves reliability, because a failed driver or file server is a process that can be restarted without rebooting. A smaller kernel is less code to port, and the system is extended by adding a server rather than by patching the kernel.

Communication between the servers costs more than a procedure call. In a monolithic kernel, a `read` is one trap followed by procedure calls from the file system into the disk driver. In a microkernel it is a message from the program to the file server, one from the file server to the disk driver, and a reply to each: four messages and at least four address-space switches. [Härtig et al. (1997)](https://os.inf.tu-dresden.de/pubs/sosp97) found Linux running as a user-level server on L4 within 5% of native Linux in AIM benchmark throughput. Linux on Mach (MkLinux) lost 5 to 7 times as much.

```mermaid
flowchart TD
    subgraph MONO[Monolithic]
        UP1[User programs]
        K1[One kernel with FS, network, drivers, VM, scheduling]
        UP1 -- syscall, then procedure calls inside the kernel --> K1
    end
    subgraph MICRO[Microkernel]
        UP2[User programs]
        FS2[File system server]
        DRV2[Disk driver server]
        MK2[Microkernel with address spaces, threads, IPC]
        UP2 -- IPC across address spaces --> FS2
        FS2 -- IPC --> DRV2
        FS2 --> MK2
        DRV2 --> MK2
    end
```

## Related notes

- [[systems/operating-systems/kernels-and-processes/kernel-abstraction|hardware modes]]
- [[systems/operating-systems/kernels-and-processes/processes|processes]]
- [[systems/operating-systems/storage-and-file-systems/file-systems|file systems]]
- [[systems/research/os-and-virtualization/unix-timesharing-system|Unix timesharing system]]
- [[systems/operating-systems/reference|operating systems reference]]
- [[systems/research/os-and-virtualization/barrelfish|multikernel]]
