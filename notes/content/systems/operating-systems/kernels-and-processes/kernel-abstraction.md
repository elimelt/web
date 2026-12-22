---
title: Hardware Modes
aliases:
  - operating-systems/lecture-notes/kernel-abstraction
  - systems/operating-systems/lecture-notes/kernel-abstraction
category: Operating Systems
tags:
  - hardware-modes
  - kernel-mode
  - user-mode
  - dual-mode-operation
date: 2024-01-08
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: What the CPU forbids code running in user mode, how it enters and leaves the privileged kernel mode, and where x86 and MIPS store the current mode.
sources:
  - title: Operating systems course lecture notes
    type: lecture
  - title: "Intel SDM, Vol. 3A"
    url: https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html
    type: spec
  - title: "MIPS32 Privileged Resource Architecture"
    url: https://courses.cs.washington.edu/courses/cse378/resources/mips32v3.pdf
    type: spec
---

On x86-64 Linux 6.18, a program that executes `hlt` receives `SIGSEGV`:

```c
int main(void) { __asm__ volatile("hlt"); return 0; }
```

```text
$ gcc -o hlt hlt.c && ./hlt
Segmentation fault
$ dmesg | tail -1
traps: hlt[7871] general protection fault ip:55f562a7b131 ... error:0
```

`hlt` is a privileged instruction. In user mode it raises a general-protection exception, which traps to a kernel handler. The CPU executes in either a privileged kernel mode or a restricted user mode, and only kernel-mode code may execute privileged instructions or access memory that the page tables reserve for the kernel. This hardware mechanism is called dual-mode operation.

Direct control of the hardware by applications would be fast but would provide no protection between applications or between an application and the system. The OS therefore performs hardware operations on the application's behalf, and the mode enforces that division.

## Dual-mode operation

- **Kernel mode** is privileged. Code executes with full access to the hardware.
- **User mode** is restricted. Code can execute only non-privileged instructions and access only pages the page table marks user-accessible, which in practice means the process's own memory.

The hardware enforces user mode through

1. **Privileged instructions.** On x86 these include `hlt`, `lidt` (load the interrupt table) and writes to control registers such as CR3 (the page-table base). Executing one in user mode raises a general-protection exception.
2. **Memory protection.** Each x86 page-table entry has a user/supervisor bit. A user-mode access to a supervisor page raises a [[systems/operating-systems/memory/page-faults|page fault]], so the kernel can be mapped into every address space without being readable by the process.
3. **A timer interrupt.** The kernel programs a hardware timer before running user code, and user code cannot mask interrupts, so the kernel regains control even from a process that never makes a system call.

A violation traps to a kernel handler, as with the `hlt` program.

## Entering and leaving kernel mode

User code cannot set the mode directly. The CPU enters kernel mode only through a trap. The same hardware step that raises the privilege level also jumps to an entry point the kernel registered in advance: the interrupt descriptor table on x86, or the `IA32_LSTAR` register for the `syscall` instruction. A process therefore gains privilege only by running code the kernel chose.

A trap is caused by a **system call**, which the program requests, by an **exception**, caused by the current instruction (a page fault, a divide by zero, a privileged instruction), or by an **interrupt** from a device or the timer, unrelated to the current instruction. The kernel returns with a privileged instruction (`iret` or `sysret` on x86, `eret` on MIPS) that restores the user program counter and lowers the privilege level in one step.

```mermaid
flowchart TD
    subgraph UM[User mode]
        APP[Application code]
    end
    subgraph KM[Kernel mode]
        H[Kernel handler]
    end
    APP -- system call --> H
    APP -- interrupt --> H
    APP -- exception --> H
    H -- return to user mode --> APP
    style APP fill:#e3f2fd
    style H fill:#e8f5e9
```

## Where the mode is stored

x86 has four privilege levels, rings 0 to 3. The current privilege level (CPL) is held in bits 0 and 1 of the CS and SS segment registers. Linux and Windows use only ring 0 (kernel) and ring 3 (applications). The separate I/O privilege level (IOPL) in bits 12 and 13 of EFLAGS sets the CPL needed to execute `in`, `out`, `cli` and `sti`. Linux sets it to 0 for ordinary processes.

MIPS32 keeps the mode in the coprocessor 0 Status register. The CPU is in kernel mode when the KSU field is `00` or either of the EXL and ERL bits is set. An exception sets EXL, so the handler starts in kernel mode whatever KSU holds, and `eret` clears EXL to return to the mode KSU names.

> [!tip] Mode switch vs. context switch
> A system call, interrupt or exception switches the CPU's *mode*, and the same process remains on the CPU throughout. A *context switch* changes which process the CPU runs, at higher cost, since it also changes the kernel stack and the page table, and the new process can start with cold TLB and cache entries (see [[systems/operating-systems/kernels-and-processes/handle-tables|handle tables]]). Most system calls and interrupts return to the process they interrupted without a context switch.

## Related notes

- [[systems/operating-systems/kernels-and-processes/processes|processes]]
- [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|the kernel abstraction]]
- [[systems/operating-systems/memory/page-faults|page faults]]
