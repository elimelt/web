---
title: Java
category: Software Engineering
date: 2026-12-07
updated: 2026-12-22
status: evergreen
description: "Notes on Java collections and records, streams and lambdas, and garbage collection, a state pattern benchmark on the JVM, and two Spring Boot reference pages."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover Java collections, records and streams, and garbage collection in the HotSpot JVM. They can be read in any order.

- [[software/java/collections-and-records|Collections and records]]: which later changes show through a list view, an unmodifiable list and a copy, and why a `HashSet` can fail to find a record whose component has changed.
- [[software/java/lambdas-and-streams|Streams and lambdas]]: when the lambdas of a stream run, on which elements and in what order, including the calls that `count()` skips.
- [[software/java/garbage-collection|Garbage collection]]: why the cost of a copying collection depends on live data only, how to predict the number of collections, and how to choose a heap size and one of the five collectors in JDK 21.
- [[systems/performance/efficiently-implementing-state-pattern-JVM|State pattern on the JVM]]: an enum field and an `AtomicReference`, timed in a benchmark that can't rank them, and what a valid benchmark needs.

Two reference pages cover Spring Boot: [[reference/cheatsheets/java-spring-boot/running|creating and running a server]] and [[reference/cheatsheets/java-spring-boot/reference|annotations]].
