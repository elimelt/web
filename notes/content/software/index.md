---
title: Software Engineering
category: Software Engineering
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Where the notes on writing, designing and testing programs are kept. Most live in other sections, and this page points to them."
---

Only the [[software/java/index|Java notes]] are kept here. The other notes on building software sit with the subject they came from:

- **To write it.** Besides Java, there is a short [[systems/operating-systems/section-notes/section-1|review of C and GDB]], for `static`, `extern`, pointers to pointers and a first debugging session.
- **To design it.** [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|Reliable, scalable and maintainable]] turns three vague words into claims about a service that you can check. [[reference/slides/system-design|Patterns for scalability and reliability]] are the slides of a talk that starts from one server and one database and adds a part for each limit it meets. [[systems/research/design-principles/index|Design principles]] are notes on two essays whose advice has outlived the machines it came from.
- **To find what's wrong with it.** [[systems/research/klee|KLEE]] shows what it takes to find an input that crashes a program, and why covering every line isn't enough. For a program that is correct and slow, go to [[systems/performance/index|performance engineering]].
