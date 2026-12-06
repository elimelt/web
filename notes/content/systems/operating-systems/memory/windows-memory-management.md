---
title: Windows Memory Management
aliases:
  - operating-systems/lecture-notes/windows-memory-management
  - systems/operating-systems/lecture-notes/windows-memory-management
category: Operating Systems
tags:
  - windows
  - virtual-memory
  - paging
  - pfn-database
  - page-replacement
  - working-set
  - standby-list
  - lru
  - superfetch
date: 2024-02-21
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: Windows PFN page states, working set trimming with global standby and modified lists, the idle-user problem and SuperFetch, and a 2013 exam question on write strides.
sources:
  - title: Windows Internals, Part 1 (Russinovich, Solomon, Ionescu)
    type: book
  - title: Operating systems course lecture notes
    type: lecture
  - title: UW CSE 451 slides, Windows memory management
    url: https://courses.cs.washington.edu/courses/cse451/25wi/lectures/14-25wi%20Windows%20MM.pdf
    type: lecture
  - title: Inside the Windows Vista Kernel, Part 2 (Russinovich, 2007)
    url: https://learn.microsoft.com/en-us/previous-versions/technet-magazine/cc162480(v=msdn.10)
    type: article
  - title: "PDC10: Mysteries of Windows Memory Management Revealed, Part Two"
    url: https://learn.microsoft.com/en-us/archive/blogs/tims/pdc10-mysteries-of-windows-memory-management-revealed-part-two
    type: article
---

The Windows memory manager records the state of every physical page in the page frame number (PFN) database, and it selects pages for replacement by combining per-process working set trimming with global standby and modified lists.

A page trimmed from a process's working set (its resident pages) waits on one of these lists with its contents intact, so a later reference maps it back without disk I/O.

## Page states in the PFN database

Each physical page has a PFN entry recording one of these states ([Windows Internals](https://www.oreilly.com/library/view/windows-internals-sixth/9780735677265/ch03s13.html)):

- **Active** (also called valid): the page is in a working set or in use by the kernel, and a valid page table entry (PTE) usually points to it.
- **Transition**: I/O on the page is in progress.
- **Standby**: the page was removed from a working set, or read ahead, and is unmodified since it was last written to disk. Its old PTE is invalid but still points to it, so the page can be returned to its process cheaply, or reused without a write.
- **Modified**: like standby, but the page was written while in use, so the frame can't be reused until the modified page writer writes it to disk.
- **Modified no-write**: like modified, but not written until allowed. NTFS uses this for metadata pages, so the log records covering a change reach disk first.
- **Free**: the page is unused but holds stale data, possibly another process's, so it is zeroed before a user process maps it unless a file read will overwrite it.
- **Zeroed**: the page is unused and filled with zeros, usually by the low-priority zero page thread. Demand-zero faults, the first touches of new memory, take pages from this list.
- **Rom**: the page is read-only memory.
- **Bad**: the page produced hardware errors and is never used.

## Replacement

Windows combines local and global page replacement, which the course slides summarize as "LRU on top of FIFO". Each working set is trimmed in approximately LRU order. Clean trimmed pages move to the standby list and dirty ones to the modified list, both maintained in FIFO order, and a process that references one of its trimmed pages recovers it through a soft fault, which requires no disk I/O. The working sets provide local, approximately LRU replacement, and the lists give trimmed pages a global second chance.

A frame for a new page comes from the zeroed list, then the free list, and only when both are empty from the standby list ([PDC10 summary](https://learn.microsoft.com/en-us/archive/blogs/tims/pdc10-mysteries-of-windows-memory-management-revealed-part-two)). Reusing a standby page invalidates its old PTE, so the previous owner's next reference to it is a hard fault.

```mermaid
stateDiagram-v2
    Active --> Standby: trimmed while clean
    Active --> Modified: trimmed while dirty
    Active --> Free: memory released or process exits
    Standby --> Active: soft fault, or repurposed for another page
    Modified --> Active: soft fault
    Modified --> Standby: written out to disk
    Free --> Zeroed: zero page thread
    Zeroed --> Active: demand-zero fault
    Free --> Active: page read from disk
```

## The idle user problem

Before Windows Vista, the single standby list was ordered only by when each page was trimmed ([Russinovich 2007](https://learn.microsoft.com/en-us/previous-versions/technet-magazine/cc162480(v=msdn.10))). While the user is away, their applications' pages go unreferenced and are trimmed to standby. A memory-intensive background job, such as an antivirus scan, then repurposes those frames. When the user returns, each of those pages takes a hard fault and is read back from disk. Russinovich calls this "after lunch syndrome".

Windows Vista gave every page a priority from 0 to 7 (5 by default, lower for speculative reads) and split the standby list into eight lists, one per priority, repurposing the lowest priority first. When memory becomes free, as when the background job exits, the SuperFetch service reads recently evicted pages back into standby at very low I/O priority.

## An exam question from 2013

From the course slides: a program on an otherwise idle system allocates an array that fits in memory and times writing every element once at each stride `i`:

```c
for (i = 1; i < Size/2; i = (i*StrideTimes)+StridePlus) {
    printf("%8lu", i);
    StartTime = clock();
    for (j = 0; j < i; j++) {
        for (k = j; k < Size; k += i) {
            Array[k] = k;
        }
    }
    EndTime = clock();
    printf(", %8.3f\n", ((double)(EndTime - StartTime)/CLOCKS_PER_SEC));
}
```

On a 4 GB Linux machine with a 1024 MB array and the stride doubling, a pass took 1.92 s at stride 1 and 1.56 s at stride 2, rose to about 22 s at strides $2^{14}$ and $2^{15}$, then fell to 1.17 s at $2^{26}$. The questions ask why the time rises and then falls, and why stride 1 is slower than stride 2 on Linux but not on Windows. The lecture gave no solution; the analysis below fits the timings and the hints on the slides (zero pages, the TLB, caches).

The last stride, $2^{26}$, is below `Size/2` only if the array has $2^{28}$ elements of 4 bytes, so a 64-byte cache line holds 16 elements and a 4 KiB page holds 1024. Stride 1 is the first pass over new memory, so each page takes a demand-zero fault inside the timed loop. Linux zeroes the frame in the fault handler; Windows takes it from the zeroed list, filled ahead of time on an idle system. From stride 16, each write in a pass touches a different cache line, evicted before the pass for the next offset returns to it; from stride 1024, each write also touches a different page and misses the TLB. At large strides, a pass writes only $\text{Size}/i$ elements, and the next pass writes their neighbors on the same lines and pages, so once those pages fit in the TLB, nearly every write hits.

## Related notes

- [[systems/operating-systems/memory/paging|paging]]
- [[systems/operating-systems/memory/page-faults|page faults]]
- [[systems/operating-systems/memory/tlb|translation lookaside buffers]]
- [[systems/operating-systems/memory/windows-rtz|Windows RtlZeroMemory]]
- [[systems/research/design-principles/locality-principle|The Locality Principle]]
