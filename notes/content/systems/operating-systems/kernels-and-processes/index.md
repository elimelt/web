---
title: Kernels and Processes
aliases:
  - systems/operating-systems/v1-kernels-and-processes/index
category: Operating Systems
tags:
  - processes-and-threads
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Three chapter notes to read in order, on what an operating system is for, how a program enters the kernel and what it can ask for there, and seven notes that go further into one of them."
authors:
  - elimelt
  - claude-opus-5-5
---

A program runs directly on the processor, and yet it can't touch a disk, another program or the kernel unless the kernel lets it. These notes say why that is wanted, how it is enforced, and what a program can ask for instead.

They follow chapters 1 to 3 of [*Operating Systems: Principles and Practice*](/systems/operating-systems/reference). Read the three chapter notes, in bold, in order. The notes listed under a chapter build on it.

## 1. What the system is for

**[What Is an Operating System?](/systems/operating-systems/kernels-and-processes/1-introductions)** How much of one could you delete if every program were correct and every user honest? With my answers from 2023 to the chapter's exercises.

## 2. Crossing into the kernel

**[The Kernel Abstraction](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction)**. Take lines out of a small kernel and see which hostile programs get in. Afterwards you know what each step of a system call protects.

- [Hardware Modes](/systems/operating-systems/kernels-and-processes/kernel-abstraction) is the processor's side: which instructions it refuses to a program, and the one comparison that decides.
- [Components of an OS](/systems/operating-systems/kernels-and-processes/components) asks whether a driver or a file system belongs inside at all, and measures what keeping it out costs.

## 3. Asking it for things

**[The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface)**. On Unix a new process starts as a copy of its parent. That explains pipelines that hang and lines that print twice.

- [Processes](/systems/operating-systems/kernels-and-processes/processes): what `kill -9` can't remove, and what survives `fork` and `exec`.
- [Handle Tables](/systems/operating-systems/kernels-and-processes/handle-tables): why `>log 2>log` loses words. Then [Objects, Handles and Reference Counts](/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts): why a Windows object can lose its name while it still exists.

## Once you want Linux itself

- [Kernel Preemption](/systems/operating-systems/kernels-and-processes/kernel-preemption): how long a woken task waits while the CPU is busy inside the kernel. It needs chapter 2.
- [Linux Scheduler Internals](/systems/operating-systems/kernels-and-processes/linux-scheduler-internals): choose the next task yourself eight times, then see the rule the kernel used. Read [uniprocessor scheduling](/systems/scheduling/1-single-resource/uniprocessor-scheduling) first.

Chapter 4 is about [threads](/systems/operating-systems/concurrency/4-concurrency-and-threads). Four [papers](/systems/research/os-and-virtualization), from Unix to the multikernel, each take something else out of the kernel.
