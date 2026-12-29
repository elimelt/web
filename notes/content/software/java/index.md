---
title: Java
category: Software Engineering
date: 2026-12-07
updated: 2026-12-22
status: evergreen
description: "Four questions about Java, each answered by one of the notes: collections and records, streams and lambdas, garbage collection, and a benchmark on the JVM."
authors:
  - elimelt
  - claude-opus-5-5
---

Answer these before you open anything. The one you're least sure of is where to start.

```java
record Hand(List<Integer> cards) {}

// set is a HashSet, cards an ArrayList
set.add(hand);
hand.cards().add(9);
set.contains(hand);  // true or false?
```

[[software/java/collections-and-records|Collections and data types]] explains what `List.of`, `copyOf` and a record each promise never to change, and what they leave open.

```java
// the list has ten elements
list.stream().map(f).count();
```

How many times does `f` run? With [[software/java/lambdas-and-streams|streams and lambdas]] you can say which lambdas run, on which elements and in what order.

A copying collector finds a gigabyte of dead objects. How much longer does it take than if there were none? [[software/java/garbage-collection|Garbage collection]] lets you predict how often a service will stop, and choose a heap size and a collector for it.

A document goes from draft to moderation to published. One thread tells a draft to move on ten million times. How many of those calls change its state? The [[systems/performance/efficiently-implementing-state-pattern-JVM|state pattern on the JVM]] compares an enum field with an `AtomicReference`, and is a lesson in reading your own benchmark.

The notes don't depend on each other. For Spring Boot there are two pages to look things up in: [[reference/cheatsheets/java-spring-boot/running|from an empty folder to a running server]], and [[reference/cheatsheets/java-spring-boot/reference|which annotation does what]].
