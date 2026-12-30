---
title: eBPF
category: Operating Systems
tags:
  - ebpf
  - linux
date: 2026-12-14
updated: 2026-12-22
status: evergreen
description: "Six notes on what it takes for Linux to run a program you hand it: loading, compiling, the verifier, maps, hooks, and running on a kernel the program was not built for. Each takes up a question that an earlier one leaves open."
authors:
  - elimelt
  - claude-opus-5-5
---

The Linux kernel will run a program you hand it, on every packet, system call or function call you choose, if it can first prove that the program is safe. Packet filters, tracers and security tools are built on it. These six notes ask what that takes.

1. [The overview](/systems/operating-systems/ebpf/overview) loads a function of five instructions into a running kernel and follows what keeps it there after the script that loaded it has ended. The compiled function contains no check of any kind. So what did the kernel compile, and how did it know that this was safe to run?
2. [The instruction set and JIT compiler](/systems/operating-systems/ebpf/isa-and-jit) answers the first question. You work out the x86 bytes of an addition by hand, and learn to tell what the kernel changed before it compiled.
3. [The verifier](/systems/operating-systems/ebpf/verifier) answers the second. It keeps a note on what each register can hold, and because those notes are rough, it also refuses programs that are safe. You learn to rewrite one so that it loads.
4. A program that loads can still be wrong. Most programs may not wait for a lock or for room, so they lose counts and events instead, without an error. [Maps and the ring buffer](/systems/operating-systems/ebpf/maps) shows where that happens and how to repair it.
5. Something has to call the program. What [a hook](/systems/operating-systems/ebpf/hooks) costs, what it can break and whether it survives an upgrade all depend on what was in that place before.
6. The next kernel may lay out its structures differently. With [BTF and CO-RE](/systems/operating-systems/ebpf/btf-and-core) a compiled program still finds its fields, and you look for the changes that fool it.

Start with part 1. After it, each of the others can be read on its own. Part 2 is the one to skip if you only want to write programs.

If your program has just been rejected, go straight to part 3. To choose a place for a probe, part 5 is enough.
