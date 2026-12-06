---
title: Objects, Handles and Reference Counts
aliases:
  - operating-systems/lecture-notes/windows-objects-handles-refcounts
  - systems/operating-systems/lecture-notes/windows-objects-handles-refcounts
category: Operating Systems
tags:
  - object-manager
  - handles
  - reference-counts
  - windows
date: 2024-01-19
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: The Windows object manager, and how its handle count and reference count decide when a kernel object's name disappears and when the object is freed, traced through closing a file.
sources:
  - title: Windows Internals, Part 1 (Russinovich, Solomon, Ionescu)
    type: book
  - title: Life Cycle of an Object (Windows driver documentation)
    url: https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/life-cycle-of-an-object
    type: docs
  - title: IRP_MJ_CLEANUP (file system driver documentation)
    url: https://learn.microsoft.com/en-us/windows-hardware/drivers/ifs/irp-mj-cleanup
    type: docs
  - title: IRP_MJ_CLOSE (file system driver documentation)
    url: https://learn.microsoft.com/en-us/windows-hardware/drivers/ifs/irp-mj-close
    type: docs
  - title: The Case of the Bloated Reference Count (Alex Ionescu, 2014)
    url: https://www.alex-ionescu.com/2014/06/
    type: article
  - title: Operating systems course lecture notes
    type: lecture
---

The Windows **object manager** is the kernel component that defines object types, names objects and issues handles to them. It tracks the lifetime of every kernel object with two counts, a handle count and a reference count.

Windows NT was written in C, which has no language support for objects, so the kernel implements its own object model. Each kernel component defines its own object types, with routines the object manager calls to create and delete them; processes, threads, sections (shared memory), files, devices, events and semaphores are all object types. The object manager supplies what every type shares: a header in front of each object that holds its type and counts, an optional name in a hierarchical namespace (for example `\Device\HarddiskVolume1`), and handles. A user process that creates or opens an object receives a handle, which resolves to the object through the process's [[systems/operating-systems/kernels-and-processes/handle-tables|handle table]].

## Two counts

The **handle count** is the number of open handles to the object. The **reference count** is the number of references of any kind, and it includes the handles: opening a handle increments both counts, and `CloseHandle` (or `ZwClose` in a driver) decrements both. Kernel code can also hold a plain pointer to an object. `ObReferenceObject`, and `ObReferenceObjectByHandle` (which turns a handle into a pointer), increment only the reference count, and each call must be matched by an `ObDereferenceObject`.

The two counts reaching zero mean different things:

- Handle count 0: no user holds the object open, and the object's name, if any, is removed from the namespace.
- Reference count 0: no code uses the object, and the object manager deletes it.

The split prevents premature deallocation: kernel code still using an object keeps it alive after the user closes every handle. A reference that is never released leaks the object.

Objects created with `OBJ_PERMANENT` are the exception: the object manager holds a reference to each one itself, so it keeps its name and stays allocated with no handles open.

## Example: closing a file

A program writes to a file and closes it while some written data is still in the file cache.

| Step | Handles | Refs |
| --- | --- | --- |
| `CreateFile` returns a handle | 1 | 1 |
| The cache manager references the file object while caching its data | 1 | 2 |
| `CloseHandle` | 0 | 1 |
| The cache manager writes the dirty data back and dereferences | 0 | 0 |

When the handle count reaches zero, the I/O manager sends the file system an `IRP_MJ_CLEANUP` request. The cache manager and memory manager may still [read and write the file](https://learn.microsoft.com/en-us/windows-hardware/drivers/ifs/irp-mj-cleanup) after this point. Only when the reference count reaches zero does the I/O manager send [`IRP_MJ_CLOSE`](https://learn.microsoft.com/en-us/windows-hardware/drivers/ifs/irp-mj-close), after which the file object is freed. A call to `CloseHandle` therefore produces a *cleanup* request, and the *close* request can arrive much later.

> [!note]- Reference counts in a debugger
> The documented contract is that each handle adds one reference. Since Windows 8.1, x64 Windows instead adds 32,767 extra references to the object when a handle is opened, and keeps a matching counter in the handle table entry that gives one back each time the handle is used ([Ionescu, 2014](https://www.alex-ionescu.com/2014/06/)). A kernel debugger therefore shows a pointer count of about 32,768 for an object with one fresh handle. The object is still freed when the count reaches zero.

## Related notes

- [[systems/operating-systems/kernels-and-processes/handle-tables|handle tables]]
