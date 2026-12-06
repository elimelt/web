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
status: evergreen
description: Index of the notes on I/O devices, disks and SSDs, and how file systems map names and offsets to blocks and survive crashes.
---

Persistent storage is slow, block-addressed and can lose writes in a crash, and file systems build named, durable files on top of it. These notes cover how the kernel drives devices, the access-time model of disks and SSDs, the requirements a file system must meet, and the directories, index structures and free-space maps that implement one.

## Reading order

1. [[systems/operating-systems/storage-and-file-systems/io-systems-secondary-storage|I/O Systems and Secondary Storage]]
2. [[systems/operating-systems/storage-and-file-systems/11-file-systems-overview|File Systems, Introduction and Overview]]
3. [[systems/operating-systems/storage-and-file-systems/13-files-and-directories|Files and Directories]]
4. [[systems/operating-systems/storage-and-file-systems/file-systems|File Systems]]
