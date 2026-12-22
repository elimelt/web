---
title: What Is an Operating System?
aliases:
  - operating-systems/v1-kernels-and-processes/1-introductions
  - systems/operating-systems/v1-kernels-and-processes/1-introductions
category: Operating Systems
tags:
  - operating systems
  - virtualization
  - virtual-memory
  - resource management
  - reliability
  - availability
  - fault isolation
date: 2023-12-22
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: What an operating system does for applications and which design goals it balances, following chapter 1 of Operating Systems, Principles and Practice, with answers to the chapter's design exercises.
sources:
  - https://www.kea.nu/files/textbooks/ospp/osppv1.pdf
  - https://doi.org/10.1145/1629575.1629596
---

An operating system (OS) is the layer of software that manages a computer's resources for its users and their applications. Chapter 1 of [*Operating Systems: Principles and Practice*](https://www.kea.nu/files/textbooks/ospp/osppv1.pdf) (Anderson and Dahlin), volume 1, describes the roles an OS plays and the goals its design balances. The answers to the chapter's exercises are informal design sketches.

## Roles of an operating system

**Referee.** The OS allocates the resources that applications share and isolates applications from one another's faults.

**Illusionist.** The OS uses abstraction to make the computer's resources appear dedicated to each application.

**Glue.** The OS provides common services, such as files and network connections, through which applications communicate and share data.

### Virtualization

Virtualization uses abstraction to create the illusion of resources that are not physically present, or of more of them than exist:

- **Virtual memory** gives each application a large private address space, larger than physical memory.
- **Virtual processors** give each application the appearance of a dedicated processor, though many applications share a few physical ones.
- **Virtual machines** run a complete operating system (the guest) as an application on another (the host).

### Services

Applications are written against the OS interface (such as POSIX) rather than against the hardware. Examples:

- **File system.** `open`, `read`, `write`, `seek`, `close`.
- **Network.** Sockets with `bind`, `connect`, `read`, `write`.
- **Process management.** `fork`, `exec`, `wait`.
- **GUI.** Windows, cut and paste, and related interaction primitives.

## Design goals

**Reliability and availability.** A reliable system does exactly what it is designed to do. Availability is the fraction of time the system is usable. It depends on the **mean time to failure** (MTTF) and the **mean time to repair** (MTTR):

$$
\text{availability} = \frac{\text{MTTF}}{\text{MTTF} + \text{MTTR}}.
$$

A system that fails every 30 days and takes an hour to restart is available $720/721 \approx 99.86\%$ of the time. A system that silently corrupts files can be highly available and still unreliable.

**Security.** A secure system cannot be compromised by a malicious attacker. Privacy is the part of security concerned with data: data stored on the computer is accessible only to authorized users. Fault isolation is necessary for security but not sufficient, since a kernel that isolates processes perfectly still enforces whatever access policy it is given.

**Portability.** A portable OS keeps its abstractions fixed as the hardware changes. The **abstract virtual machine** (AVM) is the interface the OS presents to applications: system calls, the memory model and the rules for using them. The **hardware abstraction layer** (HAL) is the interface the kernel uses to reach the hardware, so moving to a new processor changes only the HAL.

**Performance.** Measures of performance include

- **Overhead** is the added resource cost of implementing an abstraction.
- **Efficiency** is the absence of overhead.
- **Fairness** is how resources are divided among users or applications.
- **Response time** is the time from the start of a task to its completion.
- **Throughput** is the rate at which the system completes tasks.
- **Predictability** is whether response time and the other measures stay consistent over time.

**Adoption.** Adoption by users and developers is also a design goal.

These goals conflict, as when an OS gives up some performance to keep a stable interface. Performance is also often traded against complexity.

### History

Early computers ran one program at a time, and the CPU sat idle while it waited for I/O. A **batch operating system** ran a queue of jobs, loading, running and unloading each in turn, and used direct memory access (DMA) to read the next job's input while the current one ran.

**Multiprogramming** keeps several jobs in memory at once, so that when one job blocks on I/O the CPU switches to another. **Time-sharing** systems extended this to interactive users at terminals, with a timer interrupt switching the CPU among their programs often enough that each user sees a responsive machine.

Virtual machines made operating systems easier to debug. Stopping an OS on bare hardware at a breakpoint stops the whole computer; run as a guest, the OS under test can be paused and inspected while the host keeps running.

## Exercises: introduction

### 1. What is an example of an operating system as referee, illusionist and glue?

- **Referee.** The OS schedules processes and controls their access to memory and devices.
- **Illusionist.** Virtual memory gives each process its own address space.
- **Glue.** The file system and network stack give every application the same way to store and exchange data.

### 2. What is the difference, if any, between the following terms?

- **Reliability vs. availability.** Reliability is doing what the system is designed to do; availability is the fraction of time it is usable. A higher MTTF raises both.
- **Security vs. privacy.** Security is resistance to compromise by malicious users. Privacy is the narrower property that data is accessible only to authorized users.
- **Security enforcement vs. security policy.** Enforcement is the mechanism that prevents compromise. Policy is the set of rules defining what is allowed.
- **Throughput vs. response time.** Tasks completed per unit time, versus the time to complete one task.
- **Efficiency vs. overhead.** Overhead is the added cost of an abstraction; efficiency is its absence.
- **API vs. AVM.** An API is the interface any software component offers its clients. The AVM is the OS's interface to applications, which includes its system call API but also the memory model and execution environment.
- **AVM vs. HAL.** The OS interface facing applications, versus the one facing hardware.
- **Proprietary vs. open operating system.** A proprietary OS (Windows, macOS) is controlled by one company. An open OS (Linux) publishes its source code, which anyone may modify and redistribute under its license.
- **Batch vs. interactive operating system.** A batch OS runs a queue of jobs one after another without user interaction. An interactive OS responds to users while their programs run.
- **Host vs. guest operating system.** The host OS runs on the hardware and provides the virtual machine. The guest OS runs inside that virtual machine.
- **Multiprogramming vs. multiprocessing.** Multiprogramming keeps several programs in memory and switches the CPU among them, for example when one waits for I/O. Multiprocessing uses several physical processors, so programs run in parallel.

### 3. Define the term direct memory access (DMA).

DMA lets an I/O device transfer data directly between itself and main memory without the CPU copying each word. The OS tells the device where in memory to read or write, the CPU runs other work during the transfer, and the device raises an interrupt when it finishes.

### 4. Before there were operating systems, someone needed to develop solutions without being able to look them up! How would you have designed the first operating system?

This design draws on the chapter, which I had just read, and sets security aside. Assuming a compiler is available, kernel modules in C and assembly drive the hardware (CPU, disk, memory, network, monitoring). Above them, services are the users' only interface to the drivers:

- File system and disk I/O (`open`, `read`, `write`, `seek`, `close`)
- Memory allocator (`malloc`, `free`)
- Network communication (sockets)
- Process management (`fork`, `exec`, `wait`)
- Terminal and shell (stdin, stdout, stderr)
- GUI (windows, cut and paste)

The file system is a tree of directories and files. As in UNIX, file descriptors name every I/O object, including sockets, and open descriptors live in a kernel table. Writes are buffered in memory. The allocator is a linked-list `malloc` with periodic compaction and a heap sweep when a process exits; there is no virtual memory. Networking is socket reads and writes over TCP/IP, or over a direct link and a new protocol if no stack exists.

All I/O is event-driven: a process that blocks on I/O is suspended, and when the device interrupts, the OS returns it to the ready queue. Events carry what is needed to resume and are consumed from a queue. A round-robin scheduler, informed by logged statistics, switches between ready processes. Concurrency is limited to overlapping one process's I/O with another's computation.

## Exercises: system design

### 5. Suppose a computer system and all of its applications were completely bug-free and everyone in the world were completely honest and trustworthy. In other words, we need not consider fault isolation.

- **How should the operating system allocate the CPU to applications?** By round robin.
- **How should the operating system allocate physical memory to applications?** Each application gets its own memory space, which requires a virtual memory abstraction.
- **How should the operating system allocate its disk space?** Through the file system's interface for creating, deleting, reading and writing files. Blocking access to a file while it is being written is sufficient; finer-grained locking improves performance.

### 6. Now suppose the computer system needs to support fault isolation. What hardware and/or operating support do you think would be needed to do the following?

- **Protect an application's data structures in memory from being corrupted by other applications.**
- **Protect one user's disk files from being accessed or corrupted by another user.**
- **Protect the network from a virus trying to use your computer to send spam.**

Memory needs hardware support: an address translation unit that confines each process to its own address space, plus a privileged mode so that only the kernel can change those mappings. Files need per-user permissions checked by the kernel on every `open`. For the network, the kernel mediates all socket access, so it can restrict which programs may open outbound connections.

### 7. How should an operating system support communication between applications?

- **Through the file system?** Each application opens the file independently. Concurrent reads are safe, but writes must not interleave, so the OS offers several lock modes (exclusive, shared read) and lets processes share a file whenever that is safe.
- **Through messages passed between applications?** Applications read and write sockets or pipes, and pipes let programs be composed as streams.
- **Through regions of memory shared between the applications?** A kernel-owned shared region with a reentrant locking service around it.

The OS should support all three. Each has its own costs and correctness conditions.

### 8. How would you design combined hardware and software support to provide the illusion of a nearly infinite virtual memory on a limited amount of physical memory?

Main memory acts as a cache for disk. A table records where each process's memory lives. When a process blocks on I/O, the OS writes its memory to disk and gives the space to another process, then loads it back when the process is ready.

Moving whole processes is **swapping**. Paging moves single pages instead. A hardware memory management unit translates each address through a page table. Touching a page that is on disk raises a page fault, after which the OS loads that page and restarts the instruction.

### 9. How would you design a system to run an entire operating system as an application on top of another operating system?

The hardware presents fixed interfaces, so emulating them simulates the hardware. A guest OS running on the simulated hardware is an application on the host, isolated so that it cannot reach host resources directly.

### 10. How would you design a system to update complex data structures on disk in a consistent fashion despite machine crashes?

A write-ahead log records each update before it is applied. Each record describes one change and carries an increasing ID, and a durable counter holds the last ID applied. A record must reach disk before the change it describes, and an update is done only once its records, ending with a commit record, are on disk. Records can be batched in memory for throughput, but a batch is flushed before any of its changes are written in place. After a crash, recovery replays committed records past the counter and discards uncommitted ones. Replaying from the start also works if records are idempotent.

### 11. Society itself must grapple with managing resources. What ways do governments use to allocate resources, isolate misuse, and foster sharing in real life?

Taxes allocate resources, and laws and regulations prevent misuse and foster sharing. Public services such as fire departments are funded by taxes, and laws are meant to ensure fair access to them.

### 12. Suppose you were tasked with designing and implementing an ultra-reliable and ultra-available operating system. What techniques would you use? What tests, if any, might be sufficient to convince you of the system's reliability, short of handing your operating system to millions of users to serve as beta testers?

I would start from a microkernel, which keeps the trusted code small, and test it extensively: unit and integration tests, fuzzing, and fault injection, with monitoring and telemetry from deployed machines. Formal verification is feasible for a kernel that small: [seL4](https://doi.org/10.1145/1629575.1629596), about 8,700 lines of C and 600 of assembly, has a machine-checked proof that its implementation follows its specification.

### 13. For the computer you are currently using, how should the operating system designers prioritize among reliability, security, portability, performance, and adoption? Explain why.

As a user of a MacBook Pro, I consider security, performance and adoption the most important. As a developer, I would also value portability and, secondarily, reliability. macOS runs only on Apple hardware, yet the OS itself has been ported twice (PowerPC to Intel in 2006, Intel to Apple silicon in 2020), which is portability in the HAL sense.

## Related notes

- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]
- [[systems/operating-systems/reference|Operating Systems Reference]]
- [[systems/research/os-and-virtualization/xen|Xen and the Art of Virtualization]]
- [[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|I/O Systems and Secondary Storage]]
- [[systems/research/os-and-virtualization/barrelfish|The Multikernel, A new OS architecture for scalable multicore systems]]
