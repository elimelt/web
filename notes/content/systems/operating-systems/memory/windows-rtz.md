---
title: "Hard Lessons Learned: Windows RtlZeroMemory"
aliases:
  - operating-systems/lecture-notes/windows-rtz
  - systems/operating-systems/lecture-notes/windows-rtz
category: Operating Systems
tags:
  - rtlzeromemory
  - interrupt-handling
  - windows
  - optimization
  - debugging
date: 2024-01-10
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Early Windows NT zeroed memory through floating point registers that its interrupt path did not save, and a memory copy in an interrupt handler turned this into a file system bug. Windows and Linux now require kernel code to save that state before using it.
sources:
  - title: Gary Kimura, RtlZeroMemory (UW CSE 451 slides)
    url: https://courses.cs.washington.edu/courses/cse451/24wi/lectures/Extra%2001-24wi%20Rtl%20Zero%20Memory.pdf
    type: lecture
  - title: Using extended processor features in Windows drivers
    url: https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/floating-point-support-for-64-bit-drivers
    type: documentation
  - title: KeSaveFloatingPointState (wdm.h)
    url: https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/wdm/nf-wdm-kesavefloatingpointstate
    type: documentation
  - title: Linux kernel Floating-point API
    url: https://docs.kernel.org/core-api/floating-point.html
    type: documentation
---

During early Windows NT development, `RtlZeroMemory`, the kernel routine that fills a buffer with zeros, occasionally left nonzero bytes in a buffer, and the file system crashed on stress-test machines. Three changes that were each reasonable on their own had combined to cause it. Gary Kimura, the engineer assigned the bug, recounts it in a CSE 451 lecture at the University of Washington.

## The changes

**Zeroing through the floating point registers.** A zeroing loop clears one register and stores it to successive addresses, so its throughput grows with the width of that register. If a floating point register holds 8 bytes and an integer register holds 4, zeroing a 4 KB page takes 512 stores instead of 1,024. The floating point registers were the widest on the machine, so `RtlZeroMemory` and `RtlCopyMemory`, which copies one buffer to another, were changed to use them.

**Not saving floating point state on interrupts.** The interrupt path must save every register the handler may overwrite and restore it before returning to the interrupted code. To make interrupts faster, a senior engineer two levels above Kimura changed the interrupt path to save only the registers that device drivers were expected to use. Drivers were not expected to perform floating point arithmetic, so the floating point registers were not saved.

**Copying memory in an interrupt handler.** Later, another engineer began calling `RtlCopyMemory` from an interrupt handler.

## Finding it

Each new build ran nightly stress tests on many machines. Part of the file system began to bug check on several of them, blocking the release. A bug check is the Windows term for a fatal system error, shown as a blue screen.

Code review found nothing, since the failing code had run correctly for a long time. Kimura then added an assertion immediately after a call to `RtlZeroMemory` that checked that every byte of the buffer was zero. That night the assertion fired on many machines.

## The cause

The failure took all three changes, meeting in one sequence of events.

1. The file system calls `RtlZeroMemory`, which loads zero into a floating point register and begins storing it across the buffer.
2. An interrupt arrives partway through. The interrupt path does not save the floating point registers.
3. The interrupt handler calls `RtlCopyMemory`, which loads data into the same register.
4. The handler returns. The register now holds the last value the copy loaded.
5. `RtlZeroMemory` resumes and stores that value over the rest of the buffer.

The bytes zeroed before the interrupt are correct, and every later store writes unrelated data from the copy. No error is raised at the point of corruption. The failure appears later, when the file system reads the buffer.

An interrupt that copies memory had to land inside a zeroing loop, so the failure was intermittent.

## Floating point state in kernels today

Kernels do not save floating point and vector state on every entry, because it is large. The `FXSAVE` image of the x87 and SSE registers is 512 bytes, and with AVX-512 or AMX enabled the `XSAVE` area grows to several kilobytes. The 32-bit x86 integer registers take under 100 bytes. Windows and Linux instead require kernel code to save that state explicitly before use.

- **Windows.** Drivers wrap floating point code between `KeSaveExtendedProcessorState` and `KeRestoreExtendedProcessorState` (or the older `KeSaveFloatingPointState` pair). On x64, the x87 and MMX registers are unavailable to drivers, and saving SSE state is unnecessary. AVX registers must be saved explicitly and cannot be used in an interrupt service routine.
- **Linux.** Kernel code is normally prohibited from using floating point registers and is compiled with flags that stop the compiler from emitting such instructions. Code that needs them, such as RAID parity and some cryptography, is built separately. It brackets its use with `kernel_fpu_begin()` and `kernel_fpu_end()`, which are only guaranteed to work from process context.

Without these flags, a compiler may implement a structure copy or an inlined `memset` with vector registers. That would reproduce the bug with no floating point code in the source.

## An unwritten contract

The interrupt optimization depended on an unwritten contract that interrupt-time code does not touch floating point registers. The change to the memory routines broke that contract, and nothing at their call sites showed it. A change in one component of an operating system can break another component with no direct relationship to it. Kimura wrote none of the three changes but was assigned the bug and was responsible for locating it.

## Related notes

- [[systems/operating-systems/kernels-and-processes/kernel-abstraction|Hardware modes]]
- [[systems/operating-systems/memory/windows-memory-management|Windows memory management]]
- [[systems/operating-systems/section-notes/lab-3-questions|Lab 3 Questions]]
