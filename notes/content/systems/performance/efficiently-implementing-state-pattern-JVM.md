---
title: JVM Performance with State Pattern Optimizations
aliases:
  - performance-engineering/efficiently-implementing-state-pattern-JVM
category: Performance Engineering
tags:
  - jvm
  - state-pattern
  - performance-optimization
  - multithreading
  - atomic-reference
  - benchmarks
date: 2024-12-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: A comparison of an enum-based inline state pattern and a polymorphic state pattern using AtomicReference on the JVM, with single-threaded and multi-threaded timing runs. Hardware, JVM version and the full benchmark harness were not recorded.
sources:
  - title: "State pattern (Refactoring Guru)"
    url: https://refactoring.guru/design-patterns/state
    type: docs
  - title: "Java Language Specification, SE 21, §8.9.1 Enum Constants"
    url: https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.9.1
    type: spec
  - title: "Java Language Specification, SE 21, §17.4 Memory Model"
    url: https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4
    type: spec
  - title: "AtomicReference (Java SE 21 API)"
    url: https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/atomic/AtomicReference.html
    type: docs
  - title: "JMH, the Java Microbenchmark Harness"
    url: https://github.com/openjdk/jmh
    type: code
---

The state pattern lets an object change its behavior when its internal state changes, by delegating state-dependent behavior to an object that represents the current state ([Refactoring Guru](https://refactoring.guru/design-patterns/state) describes it in detail). On the JVM it can be implemented with enum constants whose transitions are written inline, or with polymorphic state classes whose current instance is held in an `AtomicReference`. The two differ in synchronization cost and in thread safety, which matters when several threads drive transitions concurrently.

I made the comparison after reading an implementation of the state pattern written by a senior engineer on my team at AWS; nothing specific to that code is described. The question is the performance of the two implementations, particularly with multiple threads.

The hardware, OS, JVM version and `benchmark` helper were not recorded, so the numbers are an anecdote. Comparisons within one run remain informative.

## The implementations

1. **Inline state pattern using enums.** In `InlineStatePattern`, states are enums with direct in-line transitions. A state change is a check and an assignment.
2. **Polymorphic state pattern with lazy transitions.** In `PolymorphicStatePattern`, a generic context holds the current state in an `AtomicReference` for thread-safe transitions. The transition is lazy: the context writes the reference only when the next state differs from the current one.

The original classes were not kept. This sketch reconstructs the shape those descriptions imply, for a document that moves from draft through moderation to published:

```java
// Inline: each enum constant carries its own behavior and successor.
enum DocumentState {
    DRAFT {
        String handle(String t) { return "Draft: " + t; }
        DocumentState nextState() { return MODERATION; }
    },
    MODERATION {
        String handle(String t) { return "Moderation: " + t; }
        DocumentState nextState() { return PUBLISHED; }
    },
    PUBLISHED {
        String handle(String t) { return "Published: " + t; }
        DocumentState nextState() { return this; }
    };
    abstract String handle(String title);
    abstract DocumentState nextState();
}

// InlineStatePattern.Document
private DocumentState state = DocumentState.DRAFT; // ordinary field
String handleState() {
    DocumentState n = state.nextState();
    if (n != state) state = n;          // check, then assign
    return n.handle(title);
}

// PolymorphicStatePattern.Document (State: one class per state)
private final AtomicReference<State> state =
        new AtomicReference<>(new Draft());
String handleState() {
    State s = state.get();
    State n = s.nextState();
    if (n != s) state.compareAndSet(s, n); // lazy: CAS only on a change
    return n.handle(title);
}
```

## When each implementation applies

The inline pattern suits simple, predictable transitions on an object that one thread owns, where synchronization would be pure overhead.

The polymorphic pattern suits transitions that are complex or carry additional logic, and objects that several threads transition concurrently. Even with one thread, complex transitions can justify the polymorphic version for readability and maintainability.

## JVM costs of each approach

Both versions dispatch the same way. Each `DocumentState` constant implements its own `handle` and `nextState`, and an enum constant with a class body is an anonymous subclass of the enum type ([JLS §8.9.1](https://docs.oracle.com/javase/specs/jls/se21/html/jls-8.html#jls-8.9.1)), so `state.handle(...)` is a virtual call in both. HotSpot records the receiver classes each call site sees and inlines the call when one or two classes dominate.

The enum version stores the state in an ordinary field, so it is correct only if one thread drives the document. Under the Java memory model ([JLS §17.4](https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html#jls-17.4)), another thread may read a stale state, and two threads can both pass the `n != state` check and apply the same transition. Declaring the field `volatile` fixes visibility but not this check-then-act race.

The `AtomicReference` version closes the race with compare-and-swap (CAS): `compareAndSet(s, n)` installs `n` only if the reference still holds `s`. `get()` is a volatile read, which on x86 compiles to an ordinary load. A CAS needs exclusive ownership of the cache line, and under contention failed attempts retry. Because the transition is lazy, a document whose state does not change only reads the reference.

## Predictions

1. **Single-threaded.** `InlineStatePattern` should be faster because it avoids `AtomicReference` overhead.
2. **Multi-threaded.** At low contention, `InlineStatePattern` should still be faster because it has fewer synchronization requirements. Under high contention, CAS retries in `PolymorphicStatePattern` may limit its performance.

## Results

### Single-threaded

```java
var doc1 = new InlineStatePattern.Document("Single-threaded Test");
benchmark("Inline State Pattern - Single Thread", 10_000_000, doc1::handleState);

var doc2 = new PolymorphicStatePattern.Document("Single-threaded Test");
benchmark("Polymorphic State Pattern - Single Thread", 10_000_000, doc2::handleState);
```

```txt
Inline State Pattern - Single Thread: 201363 µs for 10000000 iterations (0.02 µs/op) - Last result: Published: Single-threaded Test
Polymorphic State Pattern - Single Thread: 133314 µs for 10000000 iterations (0.01 µs/op) - Last result: Published: Single-threaded Test
```

The prediction was wrong. The polymorphic version completed 10M iterations in 133 ms against 201 ms for the inline version, 34% less time. Every run in the logs ends in `Published`, which suggests a terminal state whose successor is itself. If so, neither version transitions after the first two calls, the loop mostly measures `handle` on a settled state, and the 68 ms gap is not a transition cost. Each loop ran once, with JIT compilation inside the timed region, and such loops depend on run order, as the low-contention runs show.

### Multi-threaded, low contention

```java
var sharedDoc1 = new InlineStatePattern.Document("Multi-thread Test");
Thread[] threads1 = new Thread[4];
for (int i = 0; i < threads1.length; i++) {
    threads1[i] = new Thread(() -> {
        benchmark("Inline Pattern - Multi-thread Low Contention", 2_500_000, sharedDoc1::handleState);
    });
    threads1[i].start();
}

var sharedDoc2 = new PolymorphicStatePattern.Document("Multi-thread Test");
Thread[] threads2 = new Thread[4];
for (int i = 0; i < threads2.length; i++) {
    threads2[i] = new Thread(() -> {
        benchmark("Polymorphic Pattern - Multi-thread Low Contention", 2_500_000, sharedDoc2::handleState);
    });
    threads2[i].start();
}
```

First run, both tests in one JVM:

```txt
Polymorphic Pattern - Multi-thread Low Contention: 339159 µs for 2500000 iterations (0.14 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 360859 µs for 2500000 iterations (0.14 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 348844 µs for 2500000 iterations (0.14 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 375313 µs for 2500000 iterations (0.15 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 342431 µs for 2500000 iterations (0.14 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 368308 µs for 2500000 iterations (0.15 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 368001 µs for 2500000 iterations (0.15 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 385776 µs for 2500000 iterations (0.15 µs/op) - Last result: Published: Multi-thread Test
```

The two were close, with per-thread averages of 356043.75 µs (0.1424 µs/op) for polymorphic and 366129.0 µs (0.1465 µs/op) for inline, inline slightly slower. To test whether run order explained the result, I swapped the order of the tests:

```txt
Polymorphic Pattern - Multi-thread Low Contention: 494816 µs for 2500000 iterations (0.20 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 481862 µs for 2500000 iterations (0.19 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 491883 µs for 2500000 iterations (0.20 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 492075 µs for 2500000 iterations (0.20 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 455870 µs for 2500000 iterations (0.18 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 491346 µs for 2500000 iterations (0.20 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 483745 µs for 2500000 iterations (0.19 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 475941 µs for 2500000 iterations (0.19 µs/op) - Last result: Published: Multi-thread Test
```

This time the averages were 490159.0 µs (0.1961 µs/op) polymorphic and 476725.5 µs (0.1907 µs/op) inline, so the faster implementation changed with the ordering.

To remove the effect of ordering, I ran each test in its own JVM instance:

```txt
Polymorphic Pattern - Multi-thread Low Contention: 372321 µs for 2500000 iterations (0.15 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 387558 µs for 2500000 iterations (0.16 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 402434 µs for 2500000 iterations (0.16 µs/op) - Last result: Published: Multi-thread Test
Polymorphic Pattern - Multi-thread Low Contention: 407174 µs for 2500000 iterations (0.16 µs/op) - Last result: Published: Multi-thread Test
```

```txt
Inline Pattern - Multi-thread Low Contention: 397600 µs for 2500000 iterations (0.16 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 398064 µs for 2500000 iterations (0.16 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 392855 µs for 2500000 iterations (0.16 µs/op) - Last result: Published: Multi-thread Test
Inline Pattern - Multi-thread Low Contention: 419996 µs for 2500000 iterations (0.17 µs/op) - Last result: Published: Multi-thread Test
```

In separate JVMs the averages were 392371.75 µs (0.1569 µs/op) polymorphic and 402128.75 µs (0.1609 µs/op) inline. The inline pattern was again slower, by about 2%.

Per operation, both versions ran 7 to 15 times slower with four threads sharing one document than with one thread. That slowdown is common to both, far larger than the gap between them, and its source is not visible without the `benchmark` helper.

### High contention

```java
var highContDoc1 = new InlineStatePattern.Document("High Contention Test");
var highContDoc2 = new PolymorphicStatePattern.Document("High Contention Test");

for (int i = 0; i < 8; i++) {
    new Thread(() -> {
        benchmark("Inline Pattern - High Contention", 1_250_000, highContDoc1::handleState);
    }).start();
}

for (int i = 0; i < 8; i++) {
    new Thread(() -> {
        benchmark("Polymorphic Pattern - High Contention", 1_250_000, highContDoc2::handleState);
    }).start();
}
```

The prediction was that CAS retries would degrade `PolymorphicStatePattern` as the thread count rises. The output of this run was not recorded, so the high-contention case remains open. With a terminal state and lazy transitions, this setup issues at most two successful CAS operations per document at any thread count; measuring CAS contention needs a state machine that keeps transitioning, such as one that cycles from published back to draft.

## What the numbers say

The measurements contradict the initial prediction. The polymorphic pattern took 34% less time single-threaded and about 2% less at 4 threads in the isolated-JVM runs; with the run order swapped, the inline pattern was 3% faster. The low-contention differences are within run-to-run variation, so for a document settled in its final state the two cost about the same, and reading the state through an `AtomicReference` added no measurable overhead. The runs did not exercise transitions under contention, where the CAS costs something and the inline version is incorrect. Absent profiler evidence, correctness under concurrency and maintainability are a reasonable basis for choosing. A more rigorous comparison would use [JMH](https://github.com/openjdk/jmh) to handle warmup and dead-code elimination, record the JVM and hardware, and use a workload that keeps transitioning.
