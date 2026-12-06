---
title: Files and Directories
aliases:
  - operating-systems/v4-persistent-storage/13-files-and-directories
  - systems/operating-systems/v4-persistent-storage/13-files-and-directories
category: Operating Systems
tags:
  - directories
  - index structures
  - free space maps
  - locality heuristics
  - file systems
  - persistence
  - performance
date: 2024-01-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Notes on chapter 13 of OSPP, covering the four components of file system implementations (directories, index structures, free space maps and locality heuristics), how directories map names to files, how index structures locate blocks, and FAT as a case study, with FFS, NTFS and ZFS outlined for comparison.
sources:
  - title: "Operating Systems: Principles and Practice (2nd ed.), Anderson and Dahlin, chapter 13"
    url: https://ospp.cs.washington.edu/
    type: textbook
---

Chapter 13 of [Operating Systems: Principles and Practice](https://ospp.cs.washington.edu/) treats file system implementation, that is, how a file system maps a file name and an offset to blocks on a storage device while remaining fast, flexible, persistent and reliable. The abstraction being implemented is described in [[systems/operating-systems/storage-and-file-systems/11-file-systems-overview|file-system overview]].

## Implementation Overview

Most file system implementations combine four components:

1. **directories**, which map names to file numbers
2. **index structures**, which map file numbers and offsets to storage blocks
3. **free space maps**, which track which blocks are available
4. **locality heuristics**, which decide where to put data

### Directories and Index Structures

Resolving a file name and offset to a storage block happens in two steps. The directory maps the name to a file number, then the index structure maps that file number and offset to a block. The index is usually some form of tree.

```mermaid
flowchart LR
    N[File name + offset] --> D[(Directory)]
    D -->|file number| IX[(Index structure)]
    IX -->|block address| B[Storage block]
    style D fill:#e3f2fd,stroke:#1565c0
    style IX fill:#e3f2fd,stroke:#1565c0
    style B fill:#e8f5e9,stroke:#2e7d32
```

### Free Space Maps

The free space map tracks which blocks are free and which are in use. Its basic requirement is correctness; an allocator built on it can also choose blocks that improve the spatial locality of each file. Many file systems implement the free space map as a bitmap in persistent storage.

### Locality Heuristics

The OS chooses where to place data to increase spatial locality. A common heuristic stores files from the same directory in the same region of the disk, since those files tend to be accessed together. Some systems also periodically _defragment_ the disk, rewriting files to be contiguous.

## Directories: Naming Data

A directory can simply be a file holding name to file number mappings. Name resolution starts from a predefined file number for the root directory. The Unix Fast File System (FFS) and Linux ext2, ext3 and ext4 use 2; in ext4, inode 0 does not exist and inode 1 holds the [list of defective blocks](https://docs.kernel.org/filesystems/ext4/special_inodes.html). Resolving `/home/alice/notes.txt` reads directory 2 to find the file number of `home`, reads `home` to find `alice`, and reads `alice` to find `notes.txt`, one directory lookup per path component.

Directories are files, but the OS exposes them through a separate API so that user processes cannot corrupt the directory structure by accident. Entries change only through system calls such as `link`, `unlink`, `rename` and `mkdir`. Processes list a directory with [`readdir(3)`](https://man7.org/linux/man-pages/man3/readdir.3.html), which Linux implements with the [`getdents64`](https://man7.org/linux/man-pages/man2/getdents.2.html) system call; on Linux, [`read(2)`](https://man7.org/linux/man-pages/man2/read.2.html) on a directory fails with `EISDIR`.

### Internals

A simple list of name and file number pairs is sufficient, and early Unix systems used one. Modern file systems such as Linux XFS, Microsoft NTFS and Oracle ZFS use trees to support large directories.

OSPP illustrates this with XFS, which stores a large directory inside a file as a B+ tree. The variable-size directory entries sit at the start of the file, the tree's root node lives at a known offset, and the fixed-size internal and leaf nodes follow the root. In the Linux implementation that offset is 32 GiB into the directory's logical address space (`XFS_DIR2_LEAF_OFFSET` in [`xfs_da_format.h`](https://git.zx2c4.com/linux-rng/plain/fs/xfs/libxfs/xfs_da_format.h)), and the tree is keyed on a 32-bit hash of each name. A lookup hashes the name, walks the tree to a leaf entry holding that hash, and follows the entry's address to the directory entry at the start of the file.

### Links

Hard links are multiple names, and so multiple directory entries, for the same file. The file system keeps a link count with the file; `unlink` decrements it, and the file is freed once the count reaches zero and no process still has it open ([`unlink(2)`](https://man7.org/linux/man-pages/man2/unlink.2.html)). A soft (symbolic) link is a separate file whose content is a path name. Following it restarts name resolution at that path, so a soft link can refer to another file system or to a name that no longer exists.

Hard links constrain where metadata is stored. If metadata were kept in the directory entry, two entries for the same file would hold two copies that could diverge, so metadata is stored with the file itself, in the index structure.

## Files: Finding Data

The index structures of file systems are generally designed to:

- Locate the disk blocks belonging to a file
- Maximize sequential data placement
- Provide efficient access to all blocks
- Minimize overhead for small files
- Scale to large files
- Provide a place for metadata

Storage hardware arranges data in *sectors* (magnetic disk) or *pages* (flash), but file systems allocate in *blocks*, a power-of-two multiple of the sector or page size. Linux file systems commonly use 4 KB blocks, eight 512-byte sectors. FAT and NTFS call blocks *clusters*. File systems also place data in variable length runs of contiguous blocks called *extents* (NTFS calls them *runs*).

## Case Study: FAT

FAT is a simple file system whose index structure is a linked list. It remains in use on flash drives and SD cards. Its 32-bit variant, FAT32, [reserves the high 4 bits](https://learn.microsoft.com/en-us/previous-versions/aa364047(v=vs.85)) of each entry, so a volume has at most $2^{28}$ clusters, and a directory entry records a file's size in 32 bits, so a file holds at most $2^{32} - 1$ bytes (4 GiB minus one byte).

The FAT itself is an array of 32-bit entries, one per cluster, stored in its own region near the start of the volume. A file is a linked list threaded through the FAT: each entry holds the index of the file's next cluster. A directory entry maps a file name to the file's first cluster and also holds the file's size, timestamps and attributes.

The FAT doubles as the free space map. The OS scans for unused entries (0x00000000) to find free clusters.

FAT uses simple allocation strategies like first-fit or next-fit, which fragment over time, so some implementations ship a defragmentation tool that rewrites files contiguously. The FAT defragmenter in Windows XP tries to rewrite each file into a single extent.

Its simplicity accounts for its continued use. Beyond simple storage devices, some applications use FAT-style layouts internally; Anderson and Dahlin note a FAT-like file system embedded in the .doc format used by Microsoft Word from 1997 to 2007.

The same design sets FAT's limits. Without defragmentation, first-fit and next-fit allocation scatter a file's clusters, so locality is poor. Reaching an offset means walking the list, so random access costs time linear in the offset. Metadata lives in the directory entry, which leaves no room for owners or access control and rules out hard links for the reason given under [[#Links]]. Volume and file sizes are capped by the limits above, and updates are not transactional, so a crash partway through an update can leave the FAT and the directories inconsistent until a checker such as `chkdsk` repairs them.

> [!example] Random access in FAT
> A 1 GiB file with 4 KiB clusters spans 262,144 clusters. Locating its last cluster starts at the first cluster named in the directory entry and follows 262,143 next pointers. The file's entries alone occupy 1 MiB of the FAT, so the walk is fast only when that part of the FAT is cached.

## Other Index Structures

**Unix Fast File System (FFS)**: a tree-based multi-level index (the inode with direct and indirect pointers), plus many locality heuristics for good spatial locality. Linux's ext2 and ext3 are based on FFS.

```mermaid
flowchart TD
    subgraph INODE[Inode]
        M[Metadata]
        DP[Direct pointers]
        IP[Indirect pointer]
        DIP[Double-indirect pointer]
    end
    DP --> D1[Data block]
    DP --> D2[Data block]
    IP --> IB[Indirect block of pointers]
    IB --> D3[Data block]
    IB --> D4[Data block]
    DIP --> DIB[Double-indirect block]
    DIB --> IB2[Indirect block of pointers]
    IB2 --> D5[Data block]
    style INODE fill:#e3f2fd,stroke:#1565c0
    style D1 fill:#e8f5e9,stroke:#2e7d32
    style D2 fill:#e8f5e9,stroke:#2e7d32
    style D3 fill:#e8f5e9,stroke:#2e7d32
    style D4 fill:#e8f5e9,stroke:#2e7d32
    style D5 fill:#e8f5e9,stroke:#2e7d32
```

In ext2 and ext3 the inode holds 12 direct pointers followed by one single-, one double- and one triple-indirect pointer ([ext4 documentation](https://docs.kernel.org/filesystems/ext4/ifork.html)); the diagram omits the triple-indirect level. With 4 KB blocks and 4-byte block numbers, an indirect block holds 1024 pointers. The direct pointers then cover the first 48 KB of a file, the single-indirect block the next 4 MB, the double-indirect tree the next 4 GB, and the triple-indirect tree 4 TB. Small files require no indirect blocks, and each level of indirection multiplies the addressable size by 1024 while adding one block read to reach data at that depth.

**NTFS**: a tree-based structure more flexible than FFS's fixed indexing scheme, indexing variable-sized extents instead of individual blocks. Each file has a record, 1 KB by default, in the Master File Table (MFT). A small file's data is stored in the record itself (*resident*); larger data moves to clusters outside the MFT, and the record lists them as runs of a starting cluster and a length ([Microsoft](https://learn.microsoft.com/en-us/archive/blogs/askcore/the-four-stages-of-ntfs-file-growth)). Ext4, XFS and Apple's HFS+ also index files by extents.

**ZFS**: **copy-on-write**, writing new versions of files to free disk space instead of overwriting old versions. Because a rewritten block has a new address, its parent pointer block is rewritten too, up to the root of the tree. This optimizes for reliability and write performance.

## Related notes

- [[systems/operating-systems/storage-and-file-systems/11-file-systems-overview|file-system overview]]
- [[systems/databases/foundations/ch3-storage-and-retrieval|storage and retrieval techniques]]
- [[systems/operating-systems/storage-and-file-systems/file-systems|file systems]]
