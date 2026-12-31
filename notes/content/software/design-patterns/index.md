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

Each page covers one pattern: the idea, the smallest code that shows it, implementations from real systems, and where it doesn't fit. The code is quoted from a fixed release. Closed lines open in place, and the line numbers under each listing link to the source.

- [[software/design-patterns/iterator|Iterator]]: visiting elements without depending on how they are stored. PostgreSQL's executor, LevelDB's merging iterator, Linux lists, `sqlite3_exec`, Go range functions.
- [[software/design-patterns/observer|Observer]]: announcing an event to code that registered for it. Linux notifier chains and wait queues, epoll, Kubernetes informers.
- [[software/design-patterns/scope-guard|Scope guard]]: releasing a resource at every exit from a scope. LevelDB, the Linux cleanup macros, Rust's `MutexGuard`, Go's `defer`, PostgreSQL's resource owners.
- [[software/design-patterns/state-machine|State machine]]: choosing the response to an event by the current state. Linux TCP, etcd's Raft, Go's template lexer, rustls.
