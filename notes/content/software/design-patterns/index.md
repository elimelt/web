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
description: "Design patterns with implementations from kernels, databases and other systems code: iterator, observer, scope guard and state machine."
---

Design patterns, with implementations quoted from fixed releases of kernels, databases and other systems code. Closed parts of a listing open in place, and its line numbers link to the source.

- [[software/design-patterns/iterator|Iterator]]: visiting elements without depending on how they are stored. PostgreSQL's executor, LevelDB's merging iterator, Linux lists, `sqlite3_exec`, Go range functions.
- [[software/design-patterns/observer|Observer]]: announcing an event to code that registered for it. Linux notifier chains and wait queues, epoll, Kubernetes informers.
- [[software/design-patterns/scope-guard|Scope guard]]: releasing a resource at every exit from a scope. LevelDB, the Linux cleanup macros, Rust's `MutexGuard`, Go's `defer`, PostgreSQL's resource owners.
- [[software/design-patterns/state-machine|State machine]]: choosing the response to an event by the current state. Linux TCP, etcd's Raft, Go's template lexer, rustls.
