---
title: Memory Management
category: Operating Systems
tags:
  - operating systems
  - virtual-memory
  - paging
  - tlb
date: 2026-12-06
status: evergreen
description: "Index of the notes on virtual memory: paging, the TLB, page faults and page replacement, and Windows memory management."
---

Virtual memory gives each process its own address space and lets the kernel decide which pages occupy physical memory. These notes cover page tables and address translation, the TLB that caches translations, the handling and cost of page faults, replacement policies, and how Windows manages page frames and working sets. Measurements of TLB reach and page walks are in the [[systems/performance/microbenchmarks/tlb|TLB benchmarks]].

## Reading order

1. [[systems/operating-systems/memory/paging|Virtual Memory and Paging]]
2. [[systems/operating-systems/memory/tlb|Translation Lookaside Buffer (TLB)]]
3. [[systems/operating-systems/memory/page-faults|How the Operating System Handles Page Faults]]
4. [[systems/operating-systems/memory/windows-memory-management|Windows Memory Management]]
5. [[systems/operating-systems/memory/windows-rtz|Hard Lessons Learned: Windows RtlZeroMemory]]
