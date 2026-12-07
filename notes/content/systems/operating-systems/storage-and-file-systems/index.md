---
title: Storage and File Systems
aliases:
  - systems/operating-systems/v4-persistent-storage/index
category: Operating Systems
tags:
  - operating systems
  - file systems
  - storage
  - io
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: Index of the notes on I/O devices, disks and SSDs, and how file systems map names and offsets to blocks and survive crashes.
---

Persistent storage devices are addressed in blocks rather than bytes, and a crash can leave an update partially applied. A file system builds named, durable files and directories on such a device. It maps names to files and file offsets to blocks, chooses where to place new blocks, and keeps its metadata consistent across crashes.

[[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|I/O systems and secondary storage]] covers the device side and comes first. The two OSPP chapter notes give the requirements of a file system and the components that implement one, with FAT as the worked case. [[systems/operating-systems/storage-and-file-systems/file-systems|File systems]] treats the same design questions with ext4 as the example and adds crash consistency, journaling and the page cache. The device note and the ext4 note include measurements on a cloud VM; the chapter notes are explanations.

## Devices

- [[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|I/O Systems and Secondary Storage]]: device registers, interrupts, DMA, polling and command queues, the access-time model of disks and SSDs, a simulated disk scheduler, and fio measurements of a virtio disk.

## File system design

- [[systems/operating-systems/storage-and-file-systems/11-file-systems-overview|File Systems, Introduction and Overview]]: OSPP chapter 11 on the requirements a file system must meet, the properties of nonvolatile storage, and files, directories, links, volumes and the file system API.
- [[systems/operating-systems/storage-and-file-systems/13-files-and-directories|Files and Directories]]: OSPP chapter 13 on directories, index structures, free-space maps and locality heuristics, with FAT as a case study and FFS, NTFS and ZFS outlined.
- [[systems/operating-systems/storage-and-file-systems/file-systems|File Systems]]: inodes and directories, block maps, extents and FAT, block placement, crash consistency, and the page cache, with ext4 measurements of `fsync` and read latency.

## Related sections

- [[systems/operating-systems/memory/index|Memory management]] for the paging mechanism that the page cache and memory-mapped files share
