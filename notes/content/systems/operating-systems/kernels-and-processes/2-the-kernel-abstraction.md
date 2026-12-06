---
title: The Kernel Abstraction
aliases:
  - operating-systems/v1-kernels-and-processes/2-the-kernel-abstraction
  - systems/operating-systems/v1-kernels-and-processes/2-the-kernel-abstraction
category: Operating Systems
tags:
  - operating systems
  - kernel
  - process abstraction
  - process control block
  - address-space
  - virtual-memory
  - privileged mode
  - syscall
date: 2023-12-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 2 of OSPP on how dual-mode operation isolates processes, how x86 transfers between user and kernel mode, how system calls are validated, and how the same mechanisms support booting and virtual machines.
sources:
  - title: "Operating Systems: Principles and Practice (2nd ed.), Anderson and Dahlin, chapter 2"
    url: https://ospp.cs.washington.edu/
    type: textbook
---

Chapter 2 of [Operating Systems: Principles and Practice](https://ospp.cs.washington.edu/) treats the kernel abstraction, the means by which the kernel runs untrusted application code directly on the hardware while retaining control of the machine. The mechanism is dual-mode operation together with a small set of tightly controlled paths between user mode and kernel mode. Anderson and Dahlin state the motivation as follows:

> "A central role of operating systems is protection - the isolation of potentially misbehaving applications and users so that they do not corrupt other applications or the operating system itself."

The chapter rests on two definitions. The **kernel** is the lowest level of software on the machine. It is the first program loaded on boot, it stays in memory until shutdown, and it is the only program that runs in privileged mode. A **process** is the execution of an application program with restricted rights. The kernel manages processes, and a process must ask the kernel to perform any operation it lacks the rights to do itself.

## The Process Abstraction

A process is an instance of a program in the same sense that an object is an instance of a class. The program's instructions are stored in an executable file on disk. When the user runs it, the OS creates a new process with its own data, heap and stack, loads the executable into memory, and starts it.

The OS tracks each process in a **process control block** (PCB), which holds the process ID, the process state, the program counter, the stack pointer, memory management information and accounting information. Linux calls its PCB `struct task_struct` and links all tasks into a doubly linked list that starts from the initial task (pid 0). `ps` lists processes, and `/proc/<pid>` exposes the data of one process.

## Dual-Mode Operation

A single bit in the processor determines whether the CPU is in user mode or kernel mode. In user mode, the hardware checks every instruction and blocks anything that could harm the system. In kernel mode, those checks are disabled.

Kernel-mode code can access all of the hardware and must be trusted, so by the **principle of least privilege** operating systems run some of their own code, such as the window manager, in ordinary user-level processes. Hardware support for user mode consists of three mechanisms:

| Feature                 | Description                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| Privileged instructions | Instructions only the kernel can execute.                                                |
| Memory protection       | Processes cannot access memory that does not belong to them.                             |
| Timer interrupts        | The hardware can interrupt a running process at any time and hand control to the kernel. |

The mode bit is one of several flags in the **processor status register**, which application code cannot write directly. Intel x86 provides four privilege levels (rings 0 to 3); macOS, Windows and Linux use only ring 0 for the kernel and ring 3 for applications.

### Memory Protection and Virtual Memory

MS-DOS loaded a program directly into physical memory and gave it the whole machine, which provides no protection, fragments memory, and makes it difficult to grow the stack and heap. **Virtual memory** gives each process its own address space starting at 0, mapped to physical memory in fixed-size chunks called **pages** that the OS can move between memory and disk.

The kernel is conventionally mapped at the top of every address space and the user program at the bottom, so kernel code and data are present when a trap arrives, while page permissions keep user-mode code from touching them. Modern systems also randomize the layout (ASLR) to make attacks that depend on known addresses harder.

### Timer Interrupts

Each core has a **hardware timer** that interrupts the processor after a set interval and forces a switch into kernel mode, so the kernel regains control whatever user code does and can, for example, terminate a runaway process.

Classic Mac OS (before Mac OS X) had no timer-driven preemption. Under its cooperative multitasking, an application kept the CPU until it called into the OS for its next event, so an application stuck in an infinite loop froze the machine until restart.

## Types of Mode Transfer

A busy server may cross between kernel and user mode thousands of times per second, so the transfer must have low overhead and must be safe.

```mermaid
flowchart TD
    subgraph UM[User mode]
        APP[Application]
    end
    subgraph KM[Kernel mode]
        H[Handler runs on the kernel interrupt stack]
    end
    APP -- interrupt, external event --> H
    APP -- exception, page fault or divide by zero --> H
    APP -- system call, trap instruction --> H
    H -- resume process, start new process, switch process, or upcall --> APP
```

### User to Kernel

Three events move the processor from user to kernel mode. OSPP uses _trap_ for the synchronous ones, exceptions and system calls.

**Interrupts** signal an external event: an I/O device needs attention, the timer fired, or another processor sent an inter-processor interrupt. The CPU finishes the current instruction, saves state, switches to kernel mode and calls the matching handler; on a multicore system only one core takes a given interrupt. The alternative is to **poll** devices, which spends CPU cycles while no I/O is pending. Fast devices use **direct memory access** (DMA), reading and writing memory directly from a circular queue of requests whose entries are called **buffer descriptors**.

**Exceptions** are raised by the running instruction itself, such as a page fault or divide by zero, and are handled the same way. A debugger breakpoint is an instruction replaced by one that traps; the kernel restores the original and transfers control to the debugger. Virtualization also rests on exceptions: the host kernel catches the privileged instructions a guest kernel issues and emulates them.

**System calls** let a user program ask the kernel to act on its behalf, through a dedicated `syscall` or `trap` instruction that jumps to a pre-defined kernel address. `man syscalls` lists the Linux system calls.

### Kernel to User

The kernel returns to user mode to start a new process, to resume a process after an interrupt, exception or syscall, to switch to a different process (for example when the current one waits for I/O), or to run an upcall handler the program registered.

## Implementing Safe Mode Transfer

Safe mode transfer requires three properties.

- **Limited entry into the kernel.** User programs enter the kernel only at entry points the kernel defines.
- **Atomic changes to processor state.** The mode, program counter, stack and memory protection must change together, so no instruction ever runs with user state and kernel privilege.
- **Transparent, restartable execution.** The kernel can stop a user program at any instruction and later resume it with exactly the same state, undetectably to the process.

### Interrupt Vector Table

The hardware finds the handler through the **interrupt vector table**, an array of handler addresses indexed by interrupt, exception or trap number. The kernel fills it at boot and user code cannot modify it, so a trap can enter the kernel only where the kernel chose. On x86 (the interrupt descriptor table, in Intel terms) vectors 0 to 31 are reserved for processor exceptions such as divide error (0) and page fault (14). The OS assigns vectors 32 to 255 to device interrupts, inter-processor interrupts and software traps; 32-bit Linux uses vector 128 (`int $0x80`) for system calls.

On multicore systems the kernel chooses which core receives each device interrupt, so a web server can route a network card's interrupts to the core already handling that connection and find the data in its cache.

### Interrupt Stack

The handler runs on a kernel **interrupt stack**, never the user stack, since the user stack pointer may be invalid and another user thread could overwrite state saved there. Most operating systems allocate one kernel stack per process (per thread, in modern kernels) and point the hardware at it while the process runs, which makes it simple to switch processes from inside a handler. Its contents track the process state:

- Running in user mode: the kernel stack is empty.
- Preempted (ready, off the CPU): it holds the user state saved at the interruption.
- Waiting for I/O inside a syscall: it holds the user state plus the frames of the syscall handler and the I/O driver.

### Interrupt Masking

A privileged instruction defers interrupts during short critical sections: on x86, `cli` defers and `sti` re-enables them, on the current CPU only. The hardware buffers typically one pending interrupt per type and drops further ones, so devices keep their own queues of completed work.

### Interrupt Handlers

The handler is often part of a **device driver**. It runs with interrupts masked, so it must finish quickly and never block: it acknowledges the device, records what happened, and defers the rest to code that runs with interrupts enabled. Linux calls these the top half and the bottom half; the bottom half runs as a softirq, tasklet, workqueue item or kernel thread.

## Putting It All Together: x86 Mode Transfers

OSPP describes 32-bit x86, which is segmented: the current instruction is the code segment `cs` plus the instruction pointer `eip`, and the stack position is `ss` plus `esp`. The privilege level lives in the low two bits of `cs`, and `eflags` holds the condition codes and control flags such as the interrupt mask.

On an interrupt, exception or trap from user mode, the hardware:

1. Masks interrupts, so the switch cannot itself be interrupted.
2. Saves the user stack pointer, `eflags` and instruction pointer in internal registers.
3. Switches to the kernel interrupt stack, whose address the kernel stored in advance (on x86, in the task state segment).
4. Pushes the saved values onto that stack: `ss`, `esp`, `eflags`, `cs`, `eip`, in that order.
5. Pushes an error code if the exception carries one, as a page fault does.
6. Jumps to the handler named in the interrupt vector table.

The handler then saves the remaining general-purpose registers (`pushad`), since the interrupted code expects every register unchanged when it resumes. To return, it restores them (`popad`) and executes `iret`, which pops the instruction pointer, `eflags` and stack pointer, restoring the interrupted process and its privilege level.

After a fault such as a page fault, the saved instruction pointer names the faulting instruction, which re-executes once the kernel fixes the cause. To skip the instruction instead, the handler must advance the saved program counter, or the same exception recurs indefinitely.

## Implementing Secure System Calls

System calls are designed to look like ordinary function calls, through a pair of **stubs**, one on each side of the boundary:

1. The user program calls a library function, the user stub.
2. The user stub loads the syscall number into a register and traps into the kernel.
3. The hardware transfers control to the kernel stub, which validates the arguments and calls the real kernel routine.
4. The result returns through the kernel stub to the instruction after the trap, and the user stub returns to the program.

```mermaid
sequenceDiagram
    participant App as User program
    participant US as User stub
    participant KS as Kernel stub
    participant K as Kernel routine

    App->>US: open(filename)
    US->>KS: trap with syscall number in eax
    Note over US,KS: hardware saves PC, SP, eflags on the kernel interrupt stack
    KS->>KS: copy arguments into kernel memory, validate them
    KS->>K: Kernel_Open(localCopy)
    K-->>KS: file handle or error code
    KS-->>US: iret, return value in eax
    US-->>App: return
```

The user-level stub for `open` on x86:

```asm
 // We assume that the caller put the filename onto the stack,
 // using the standard calling convention for the x86.

 open:
 // Put the code for the system call we want into %eax.
    movl #SysCallOpen, %eax

 // Trap into the kernel.
    int #TrapCode

 // Return to the caller; the kernel puts the return value in %eax.
    ret
```

`SysCallOpen` is the syscall number and `TrapCode` the vector table index of the syscall handler. On 64-bit x86, Linux uses the `syscall` instruction instead, which jumps to an address held in a model-specific register without consulting the vector table, and passes arguments in registers. The kernel stub's four tasks are the same either way.

**Locate the arguments.** They reside in user memory, so the stub verifies that every pointer lies inside the user's address space and translates it to a kernel address.

**Copy before check.** The stub copies the arguments into kernel memory and checks the copy. A check on data still in user memory can be invalidated by another user thread that rewrites it between the check and the use, the time of check to time of use (TOCTOU) attack.

**Validate the arguments.** For `open`, the file must exist, the user must have permission to open it, and so on.

**Copy results back** into user memory, since the user program cannot read kernel memory.

```c
int KernelStub_Open() {
    char localCopy[MaxFileNameSize + 1];
    // Check that the stack pointer is valid and that the arguments are stored at
    // valid addresses.
    if (!validUserAddressRange(userStackPointer, userStackPointer + size of arguments))
        return error_code;
    // Fetch pointer to file name from user stack and convert it to a kernel pointer.
    filename = VirtualToKernel(userStackPointer);
    // Make a local copy of the filename. This prevents the application
    // from changing the name surreptitiously.
    // The string copy needs to check each address in the string before use to make sure
    // it is valid.
    // The string copy terminates after it copies MaxFileNameSize to ensure we
    // do not overwrite our internal buffer.
    if (!VirtualToKernelStringCopy(filename, localCopy, MaxFileNameSize))
        return error_code;
    // Make sure the local copy of the file name is null terminated.
    localCopy[MaxFileNameSize] = 0;
    // Check if the user is permitted to access this file.
    if (!UserFileAccessPermitted(localCopy, current_process))
        return error_code;
    // Finally, call the actual routine to open the file. This returns a file
    // handle on success, or an error code on failure.
    return Kernel_Open(localCopy);
}
```

## Starting a New Process

Before running a program, the kernel allocates and initializes a process control block, allocates memory and loads the program into it, and allocates a user stack and a kernel stack.

The kernel copies the program's arguments, such as the file name the user double-clicked, into the new process's memory, usually at the base of the new stack. It then enters user mode by the same path as any return from an interrupt: it places the initial user register values on the new kernel stack and "returns" into the start of the program with `popad` and `iret`.

That start is not `main`. The toolchain links in C runtime startup code (`crt0`, entry point `_start`) that calls `main` and then `exit`, so the process terminates cleanly when `main` returns:

```c
start(int argc, char** argv) {
    main(argc, argv);
    exit();
}
```

## Implementing Upcalls

**Upcalls** let the kernel notify a user program of an event; they are the user-level counterpart of interrupts. Unix calls them _signals_ and Windows calls them _asynchronous events_. Uses include:

| Purpose                        | Example                                                              |
| ------------------------------ | -------------------------------------------------------------------- |
| Preemptive user-level threads  | A threading library switches threads on a periodic timer upcall.     |
| Asynchronous I/O notification  | The kernel signals completion of an asynchronous syscall.            |
| Interprocess communication     | A process reacts at once to another process or to a logout.          |
| User-level exception handling  | A language runtime handles processor exceptions itself.              |
| User-level resource allocation | A garbage collector is told when its memory allocation changes.      |

Many programs need none of these and use an event loop instead. Unix signals mirror hardware interrupts:

- The kernel defines a fixed set of signal types, and a process registers a handler per type or accepts the default.
- Handlers run on the application stack or on a separate signal stack the process allocates (`sigaltstack`).
- While a handler runs, further signals of the same type are blocked, and a syscall lets the process mask signals explicitly.
- The kernel saves the interrupted registers on the handler's stack before running it and restores them when it returns.

## Booting an Operating System Kernel

On power-on the processor runs firmware: the BIOS on older PCs, UEFI on current ones. Firmware is hard to update and kernels change often, so it does as little as possible. It loads a **bootloader** from disk (a BIOS reads the fixed 512-byte first sector; UEFI reads a file from a dedicated partition) and, on systems with secure boot, verifies the bootloader's cryptographic signature before running it. The bootloader loads the kernel and jumps to it, and the kernel initializes the hardware, loads the rest of the OS, and starts the first process.

## Virtual Machines

The same machinery lets a host kernel run an entire guest OS, kernel included, in user mode. This trap-and-emulate scheme requires every privileged instruction to trap when executed in user mode, which original x86 did not satisfy (exercise 9); Intel VT-x and AMD-V added hardware support in 2005 and 2006.

**Booting the guest.** The host loads the guest bootloader from a virtual disk, which loads the guest kernel. The guest kernel points its interrupt vector table at its own handlers and loads a process into its emulated memory. To start the process it executes the return-to-user instruction (`iret` on x86); the instruction is privileged, so it traps into the host kernel, which validates the request and simulates the mode transfer exactly as the hardware would.

**System calls and exceptions.** A guest process's trap enters the host kernel, which saves the user registers onto the guest kernel's interrupt stack and runs the guest kernel's handler, still in user mode. The guest kernel's return to user level traps back into the host, which resumes the guest process as if the guest kernel had returned directly. For an exception, the host also tracks whether the guest was in virtual kernel or virtual user mode and delivers it accordingly.

**Timer interrupts.** The host returns from its own timer handler into the guest kernel's timer handler. The guest kernel may switch guest processes, and its `iret` traps back into the host, which resumes the chosen one.

**I/O.** Virtual devices need not resemble real ones. When the guest kernel fills a virtual disk's buffer descriptor ring, the host reads the descriptors and performs the write on the physical disk by any means, then delivers a completion interrupt to the guest's disk handler.

## Exercise Notes

Working drafts of answers to selected chapter exercises.

1. **Kernel stack on interrupt.** x86 switches to a kernel stack before saving process state, so user code cannot corrupt the saved state.
2. **Screen buffer protection.** An application that could write any pixel could spoof another program's interface or read what it displays.
3. **Dropping a dual-mode mechanism.** Without privileged instructions, user code could execute sensitive operations directly; without memory protection, it could modify kernel memory; without timer interrupts, it could monopolize the CPU.
4. **Browser script safety.** Sandboxing, code validation, resource limits and privilege separation.
5. **User to kernel transfers.** Interrupts, exceptions and system calls.
6. **Kernel to user transfers.** Returning from an interrupt, exception or syscall, starting a new process, switching processes, and delivering an upcall.
7. **`iret`.** On x86 `iret` is not privileged: it can return only to the same or a less privileged level, and in user mode it cannot change the interrupt-enable flag, so a user program gains nothing by executing it.
8. **Many registers.** More registers reduce memory traffic, but every register the kernel saves and restores, and every in-flight instruction a deep pipeline drains for precise exceptions, adds to the cost of a mode switch.
9. **x86 virtualization holes.** Some instructions behave differently in user mode instead of trapping. In user mode `popf` silently ignores changes to the interrupt flag, so the host never sees the guest kernel try to mask interrupts.
10. **Initial program counter.** The kernel sets it as part of the saved state it "returns" into; at machine boot, the reset vector plays this role.
11. **Virtualized I/O safety.** An I/O MMU, which limits the memory a device can reach by DMA, plus device emulation or hypervisor-mediated drivers.
12. **Syscall vs. procedure call cost.** A syscall adds a mode switch and trap handling; timing a trivial syscall (e.g. `getpid`) against a trivial function call in a loop measures the difference.
13. **No trap instruction.** A deliberately raised exception, such as an illegal instruction, can substitute.
14. **No interrupts.** The kernel can regain control by polling plus exceptions and traps, at a cost in complexity and wasted cycles.
15. **Interrupt handling steps.** Save state, identify the source, run the handler, restore state.
16. **Separate kernel stack.** Required for isolation, and because the user stack pointer may be invalid.
17. **Rogue syscall testing.** Issue syscalls with bad numbers, pointers and arguments, and check that the OS rejects each cleanly.

## Related notes

- [[systems/operating-systems/kernels-and-processes/3-the-programming-interface|the programming interface]]
- [[systems/operating-systems/kernels-and-processes/1-introductions|what is an operating system]]
- [[systems/research/os-and-virtualization/exokernel|Exokernel: An Operating System Architecture for Application-Level Resource Management]]
- [[systems/operating-systems/kernels-and-processes/handle-tables|Handle Tables]]
