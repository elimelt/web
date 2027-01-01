---
title: Design Patterns
category: Software Engineering
tags:
  - system-design
date: 2026-12-31
updated: 2026-12-31
authors:
  - elimelt
status: evergreen
description: "22 design patterns with implementations from Linux, PostgreSQL, LevelDB, SQLite, nginx, Go, Rust and other systems code."
---

Design patterns, with implementations quoted from fixed releases of kernels, databases and other systems code. Closed parts of a listing open in place, and its line numbers link to the source.

## Choosing the code that runs

- [[software/design-patterns/strategy|Strategy]]: interchangeable implementations of one job behind the same interface. TCP congestion control, Go's scanner, PostgreSQL sorts, LevelDB comparators.
- [[software/design-patterns/registry|Registry]]: finding an implementation by name among those that registered. Go's database drivers and image formats, Linux file systems and boot parameters, PostgreSQL's access methods for indexes and tables.
- [[software/design-patterns/state-machine|State machine]] (State): choosing the response to an event by the current state. Linux TCP, etcd's Raft, Go's template lexer, the TLS library rustls.
- [[software/design-patterns/template-method|Template method]]: a fixed algorithm with steps supplied by others. Java's synchronizers, Go's heap, file I/O in Linux (iomap), a PostgreSQL sort.
- [[software/design-patterns/chain-of-responsibility|Chain of responsibility]]: handlers in order, until one decides. Linux binary formats and security modules, netfilter, nginx.

## Putting one object in front of others

- [[software/design-patterns/adapter|Adapter]]: offering the interface that a caller expects. Go's `HandlerFunc`, PostgreSQL's comparison shim, 32-bit system calls, a SQLite virtual table.
- [[software/design-patterns/decorator|Decorator]]: the same interface with something added. Go's readers, SQLite's tracing layer, encrypted disks in Linux.
- [[software/design-patterns/proxy|Proxy]]: a stand-in for an object elsewhere. Kubernetes and RPC clients, the Linux file systems FUSE and overlayfs.
- [[software/design-patterns/composite|Composite]]: a group with the interface of its members. `io.MultiWriter`, PostgreSQL bitmaps, LLVM passes, control groups, GPU fences.

## Visiting elements

- [[software/design-patterns/iterator|Iterator]]: visiting elements without depending on how they are stored. PostgreSQL's executor, LevelDB's merging iterator, Linux lists, `sqlite3_exec`, Go range functions.
- [[software/design-patterns/visitor|Visitor]]: an operation over many node types, kept outside those types. Go's `ast.Walk`, javac, PostgreSQL expressions, LLVM instructions.

## Events and deferred work

- [[software/design-patterns/observer|Observer]]: announcing an event to code that registered for it. Linux notifier chains and wait queues, epoll, Kubernetes informers.
- [[software/design-patterns/event-loop|Event loop]] (Reactor): one thread that waits for many sources and calls handlers. Valkey (a fork of Redis), nginx, Go's network poller, io_uring.
- [[software/design-patterns/command|Command]]: an operation stored as data. Linux work items, io_uring, LevelDB's write batches, PostgreSQL's log, SQLite changesets.

## Creating and sharing objects

- [[software/design-patterns/builder|Builder]]: assembling a result step by step. `strings.Builder`, LevelDB tables, LLVM's `IRBuilder`, Linux mounts, rustls configurations.
- [[software/design-patterns/lazy-initialization|Lazy initialization]] (and Singleton): creating a value on first use. Go's `sync.Once`, Java holder classes, Linux `DO_ONCE`, Rust's `OnceLock`.
- [[software/design-patterns/flyweight|Flyweight]] (interning): one shared copy of each distinct value. LLVM types, stack traces and routes in Linux, Go's `unique`.
- [[software/design-patterns/object-pool|Object pool]]: keeping objects for reuse or as a reserve. nginx, Go's `sync.Pool`, the Linux mempool, `database/sql`.
- [[software/design-patterns/intrusive-data-structures|Intrusive data structures]]: the links of a container stored in its elements. Linux lists and trees, Rust's `RwLock`.

## Lifetime

- [[software/design-patterns/raii|RAII]]: an object that releases its resource at every exit from a scope. LevelDB, the Linux cleanup macros, Rust's `MutexGuard`, and for comparison Go's `defer` and PostgreSQL's resource owners.
- [[software/design-patterns/reference-counting|Reference counting]]: the last user frees the object. Linux `kref` and `percpu_ref`, Rust's `Arc`, PostgreSQL's buffer pins.
- [[software/design-patterns/copy-on-write|Copy-on-write]]: readers use a fixed version while writers create new ones. Java's `CopyOnWriteArrayList`, RCU in Linux, LevelDB, PostgreSQL.
