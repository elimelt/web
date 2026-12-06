---
title: Virtual Memory and Paging
aliases:
  - operating-systems/lecture-notes/paging
  - systems/operating-systems/lecture-notes/paging
category: Operating Systems
tags:
  - virtual-memory
  - address-space
  - paging
  - page-faults
  - fragmentation
  - page-tables
  - address-translation
  - page-replacement
  - working-set
  - lru
date: 2024-02-07
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The paging mechanism (page tables, address translation, PTE contents) and the policies of virtual memory, namely demand paging, replacement algorithms from FIFO to clock, and the working set model.
sources:
  - title: P. J. Denning, "The Working Set Model for Program Behavior" (CACM, 1968)
    type: paper
  - title: L. A. Belady, "A Study of Replacement Algorithms for a Virtual-Storage Computer" (IBM Systems Journal, 1966)
    type: paper
  - title: L. A. Belady, R. A. Nelson, and G. S. Shedler, "An Anomaly in Space-Time Characteristics of Certain Programs Running in a Paging Machine" (CACM, 1969)
    type: paper
  - title: Linux kernel documentation, /proc/sys/vm
    type: documentation
  - title: Operating systems course lecture notes
    type: lecture
---

Paging is a memory management scheme that divides a process's virtual address space into fixed-size pages and physical memory into frames of the same size, and maps each page to a frame through a per-process page table.

Since any page can occupy any frame, a process's memory need not be physically contiguous. Virtual memory adds policies that determine which pages reside in memory at a given time, among them demand paging, page replacement and the working set model.

## Why pages

Dividing memory into fixed-size pages prevents **external fragmentation**, and keeping the allocation unit small limits **internal fragmentation**.

- **external fragmentation**: free memory is broken into pieces too small and scattered to use, even though the total would be enough.
- **internal fragmentation**: a process is allocated more memory than it needs, and the excess goes unused.

From the programmer's perspective, memory is a single contiguous address space, independent of the physical memory and hardware beneath it.

## Protection

A process cannot name or address another process's memory, since every access goes through its own page table. The per-process page table is therefore the isolation boundary between processes.

Marking the first page invalid turns NULL pointer dereferences into exceptions.

## Address translation

- The page table provides a layer of indirection.
- A virtual address divides into a **virtual page number (VPN)**, which indexes the page table, and an **offset** within the page.
- The page table entry (PTE) contains the frame number.
- The physical address is the frame number concatenated with the offset.

The OS manages page tables and stores them in memory. There is one PTE per page, i.e. one per VPN. Each process has its own page table, and the page table base register (PTBR) points at the running process's table.

With 32-bit addresses and 4 KiB ($2^{12}$-byte) pages, for example, the low 12 bits of an address are the offset and the high 20 bits are the VPN. The virtual address `0x00403A7C` has VPN `0x00403` and offset `0xA7C`. If PTE `0x00403` holds frame number `0x001F2`, the physical address is `0x001F2A7C`. The offset passes through unchanged, because a page and its frame have the same size and alignment.

```mermaid
flowchart LR
    VA[Virtual address] --> VPN[Virtual page number]
    VA --> OFF[Offset]
    subgraph PT[Page table in memory, PTBR points at base]
        PTE[PTE holds frame number + bits]
    end
    VPN -->|index| PTE
    PTE --> PFN[Frame number]
    PFN --> PA[Physical address]
    OFF --> PA
    style PA fill:#e8f5e9,stroke:#2e7d32
```

## Shared frames

Multiple processes can map the same frame. Shared libraries and shared memory between processes use this. It also underlies **copy-on-write (COW)**. After `fork`, parent and child map the same frames read-only. The first write to a page raises a protection fault, and the kernel copies that page to a new frame and makes the mapping writable. Pages that are never written are never copied, so a `fork` followed by `exec` copies almost nothing.

## Page table entries

Beyond the frame number, PTEs carry:

- **valid bit**: set when the page is mapped and in memory. An access through a PTE whose valid bit is clear causes a page fault.
- **referenced bit**: set by hardware when the page is read or written, cleared by the OS. Used to approximate LRU replacement.
- **dirty/modified bit**: set by hardware when the page is written, cleared by the OS. A page whose dirty bit is clear matches its copy on disk, so evicting it requires no writeback.
- **protection bits**: read/write/execute permissions, and whether user mode may access the page, enforced in hardware.

## Advantages and costs of paging

Physical allocation is simple, since any frame on the free list can satisfy a request. External fragmentation is eliminated, since every allocation unit has the same size. Paging also extends naturally to virtual memory, because pages can be swapped in and out individually and a program need not be fully resident to run.

Paging has three costs. Internal fragmentation remains when a page is only partly used, on average half a page at the end of each contiguous region. Every memory access also requires a page table lookup, an overhead that the [[systems/operating-systems/memory/tlb|TLB]] reduces. The page table itself can be large. One PTE per page in a 32-bit address space with 4 KiB pages is $2^{20}$ PTEs, 4 MiB at 4 bytes per PTE, for every process. Multi-level page tables reduce this size; see [[systems/operating-systems/memory/page-faults#page-table-size|page table size]].

## Paged virtual memory

- The full used address space resides on secondary storage (disk) in page-sized blocks.
- The OS uses main memory as a cache for the disk.
- When a page is needed, it is transferred into a free page frame.
- With no free frames, the OS must evict a page. A dirty page is written to disk first; a clean page can be discarded.
- The entire mechanism is transparent to the application.

## Page faults

When the OS evicts a page, it clears the valid bit in its PTE and records the page's disk location in a separate data structure. A later access to that page raises an exception, and after trapping into the kernel the OS runs the page fault handler, which looks up the page on disk, reads it into a free frame, updates the page table, and restarts the instruction that faulted. If the faulting address is not part of the process's address space at all, the handler instead signals the process (a segmentation fault on Unix). The handler is described in detail in [[systems/operating-systems/memory/page-faults|page faults]].

### Hard vs soft page faults

- **Hard page fault**: the page is not in memory, and the OS must read it from disk or other backing storage.
- **Soft page fault**: the page is still in memory, so the OS can map it back in without touching backing storage. Examples are a page that the OS removed from the page table but has not yet reused, and a file page already in the page cache because another process read it.

Linux calls these major and minor faults. See also [[systems/operating-systems/memory/tlb#soft-page-faults|soft page faults]].

## Demand paging

Pages are brought into main memory only when they are referenced, so only the code and data that are used occupy memory. Systems seldom predict further ahead, but most bring in neighboring pages with the faulting one. Linux reads ahead in files accessed sequentially, and a swap fault reads in up to 8 pages that were swapped out together ([`page-cluster`](https://docs.kernel.org/admin-guide/sysctl/vm.html)). Programs can also give hints, such as `madvise(MADV_WILLNEED)`.

## Loading a program

- Create the descriptor / process control block (PCB).
- Create the page table.
- Put the address space image on disk in page-sized blocks.
- Build the page table with every PTE valid bit set to 0, and record each page's disk location in a separate data structure.
- When the process starts executing, point the PTBR at its page table.

Demand paging then brings pages in from disk as they are referenced.

## Page replacement

Reading in a page uses either an existing free frame or a frame freed by evicting another page. Suitable eviction candidates are pages that will not be referenced for some time and pages that have not been modified, since clean pages need not be written back. The OS typically maintains a pool of free pages so that allocations need not wait for an eviction, and it keeps a supply of clean pages, which can be evicted without a write to disk.

> [!tip] How the algorithms relate
> Belady's optimal algorithm cannot be implemented and serves as the reference against which the others are measured. Exact LRU requires bookkeeping on every access, and its overhead is too high in practice. Kernels approximate LRU with the referenced bit, using the clock algorithm or a variant of it; Linux uses active and inactive lists built on the same bit. [[systems/operating-systems/memory/page-faults#choosing-the-victim|Choosing the victim]] compares the policies on traces of real programs, with a simulator.

### Belady's optimal algorithm

Replace the page that will not be used for the longest time in the future. It requires knowledge of future references, so it cannot be implemented, but it gives the fewest faults possible for a given number of frames ([Belady 1966](https://doi.org/10.1147/sj.52.0078)) and serves as a benchmark for other algorithms.

### FIFO

Replace the page that has been in memory the longest. It is simple to implement. It also suffers from **Belady's anomaly**: increasing the number of frames can increase the number of page faults. On the reference string 1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5, FIFO takes 9 faults with 3 frames and 10 with 4. LRU and OPT never show the anomaly, because the pages they keep in $n$ frames are always a subset of the pages they would keep in $n+1$.

### LRU

Replace the page that has not been used for the longest time. Doing this exactly requires recording the time of the last reference to every page on every access, which has prohibitive overhead, so systems approximate it.

### Approximate LRU

Keep a counter for each page. At some regular interval, for each page:

- if the reference bit is 0, increment the counter
- if the reference bit is 1, zero the counter
- zero the reference bit

The counter then holds the number of intervals since the last reference to the page, and the page with the largest counter is the least recently used, to within one interval.

### LRU clock

Keep the pages in a circular list, each with a reference bit that is set when the page is referenced. To evict, sweep a clock hand around the list. If the page under the hand has its bit set, the bit is cleared and the hand advances; if the bit is clear, the page is evicted. The overhead is low when memory is plentiful, since evictions are rare and the hand seldom moves.

With a large memory, a sweep takes so long that most pages are referenced again before the hand returns, and the bits distinguish few pages. BSD's two-handed clock addresses this: a leading hand clears reference bits, and a trailing hand a fixed distance behind evicts pages whose bits are still clear, so a page survives only if it is referenced between the two hands.

## Locality

- **Temporal locality**: a memory location accessed now is likely to be accessed again soon.
- **Spatial locality**: locations near an accessed location are likely to be accessed soon.

[[systems/research/design-principles/locality-principle|Locality]] keeps paging infrequent and makes it worthwhile for the OS to bring in multiple pages at once. Paging relies on the assumptions that a page brought into memory is referenced many times and that, on average, the pages brought in are used.

## Local vs global replacement

Local replacement means each process evicts only from its own set of pages. Global replacement lets the OS evict any page, regardless of which process owns it. Linux replaces globally, except that a memory cgroup that reaches its limit reclaims from its own pages.

Global replacement is typically implemented with a shared pool of free pages, and it allows the OS to allocate frames to the processes with the greatest demand, which can reduce the total number of page faults.

## Working set model

Denning's working set model defines:

- $t$: time, measured in the process's own execution time (virtual time), which excludes time spent suspended
- $w$: the working set window, often measured in page references

The working set $WS(t,w)$ is the set of pages referenced in the interval $(t-w, t]$, the last $w$ units of time. Its size $|WS(t, w)|$ varies over time, and during a period of poor locality it can become very large.

**Thrashing** is the condition in which processes spend more time paging than executing, because each one's faults evict pages the others are about to use. The working set policy prevents it through load control: a process runs only if memory has room for its whole working set, and when the working sets together exceed memory, the OS suspends a process and frees its frames ([Denning 1968](https://doi.org/10.1145/363095.363141)).

## Related notes

- [[systems/operating-systems/memory/page-faults|page faults]]
- [[systems/operating-systems/memory/tlb|translation lookaside buffers]]
- [[systems/operating-systems/memory/windows-memory-management|Windows memory management]]
- [[systems/research/design-principles/locality-principle|The Locality Principle]]
- [[systems/operating-systems/section-notes/lab-3-questions|Lab 3 Questions]]
