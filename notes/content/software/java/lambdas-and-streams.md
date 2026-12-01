---
title: Java Streams and Lambdas
aliases:
  - teaching/modern-java/lambdas-and-streams
category: Software Engineering
tags:
  - java
  - streams
  - lambdas
  - functional-programming
  - collections
date: 2024-12-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Java streams and lambdas and the reason for their introduction, with imperative and declarative versions of filtering, mapping, matching, summing and grouping, and the rules on laziness, single use and variable capture.
sources:
  - title: java.util.stream package documentation (Java 21)
    url: https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/package-summary.html
    type: docs
  - title: "Java Language Specification (SE 21), 15.27: Lambda Expressions"
    url: https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.27
    type: docs
---

A Java stream (`java.util.stream.Stream`) is a sequence of elements that supports aggregate operations, such as filtering, mapping and reduction, composed into a pipeline. A lambda expression is an anonymous function whose type is a functional interface, and lambdas supply the per-element behavior of stream operations.

Streams and lambdas express collection operations in a *declarative* style. The *imperative* style, with loops and conditionals, is the one taught in the 12x/14x series at UW, and it becomes verbose for simple operations. The following method is an example:

```java
List<User> getAdmins(List<User> users) {
    List<User> admins = new ArrayList<>();
    for (User user : users) {
        if (user.isAdmin()) {
            admins.add(user);
        }
    }
    return admins;
}
```

It iterates over the list and keeps the users that are admins. A check that *all* users are admins has the same structure:

```java
boolean allAdmins(List<User> users) {
    for (User user : users) {
        if (!user.isAdmin()) {
            return false;
        }
    }
    return true;
}
```

Each of these operations takes six or more lines of loop code, and the condition that distinguishes them is a single line inside the loop.

## Java Streams

Streams resemble iterators in that they traverse the elements of a source such as a collection, and they add operations on those elements that compose into a pipeline. The admin filter becomes:

```java
List<User> admins = users.stream()
    .filter(user -> user.isAdmin())
    .collect(Collectors.toList());

// Java 16+: Stream.toList() is shorter, but its list is unmodifiable;
// admins.add(...) throws UnsupportedOperationException
List<User> admins = users.stream().filter(User::isAdmin).toList();
```

The parts of the pipeline are:

- `users.stream()` returns a `Stream<User>` over the list's elements.
- `user -> user.isAdmin()` is a lambda expression: a function, passed as an argument, that takes a `User` and returns a boolean. The method reference `User::isAdmin` is equivalent; it calls `isAdmin` on the `User` passed to it.
- `filter(...)` is an *intermediate operation*. It takes a predicate (a function that returns a boolean) and returns a new stream of the elements that satisfy it.
- `collect(...)` is a *terminal operation*. It performs a mutable reduction described by a `Collector`; `Collectors.toList()` accumulates the elements into a `List`. The [documentation](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/Collectors.html#toList()) makes no guarantee about that list's type or mutability (JDK 21 returns an `ArrayList`), whereas [`Stream.toList()`](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/Stream.html#toList()) guarantees an unmodifiable list and `Collectors.toCollection(ArrayList::new)` guarantees a mutable one.

### Laziness and single use

Intermediate operations only describe the pipeline. No element is read until a terminal operation runs. Elements then pass through stateless stages such as `filter` and `map` one at a time, so a short-circuiting terminal operation such as `findFirst` stops early:

```java
Stream<String> twoLetter = Stream.of("ana", "bo", "cy", "dee")
    .filter(n -> {
        System.out.println("filter " + n);
        return n.length() == 2;
    });
// nothing printed yet

// prints "filter ana", "filter bo"; returns Optional[bo]
twoLetter.findFirst();

// throws IllegalStateException: stream has already been operated
// upon or closed
twoLetter.count();
```

The predicate ran on two of the four elements. A stream is also single-use. The [`Stream` documentation](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/Stream.html) requires that it be operated on only once, and the JDK throws on reuse, so a second pipeline over the same data starts again from `users.stream()`.

## Lambdas

A lambda defines a function without an explicitly declared class or method, which is convenient for passing a function as an argument to another function. Each lambda below has a different functional interface type:

```java
// A lambda that takes no arguments and returns void
Runnable r = () -> System.out.println("Hello, world!");

// A lambda that takes two integers and returns an integer
BiFunction<Integer, Integer, Integer> add = (a, b) -> a + b;

// A lambda that takes a string and returns a string
Function<String, String> toUpperCase = s -> s.toUpperCase();

// A lambda that takes a string and returns a boolean
Predicate<String> isEmpty = s -> s.isEmpty();
```

In stream code, lambdas are usually passed directly as arguments and never assigned to a variable, so these interface names are rarely written. A lambda assigned to a variable requires an explicit functional interface type such as those above. `var` cannot be used (`var f = () -> 1;` fails with "lambda expression needs an explicit target-type"), since a lambda has no type of its own until a target type supplies one.

A lambda body can use local variables of the enclosing method only if they are final or *effectively final*, meaning never assigned after initialization ([JLS 15.27.2](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.27.2)). The loop-style accumulator therefore does not carry over:

```java
String role = "eng";  // effectively final, so this compiles
long engineers = users.stream()
    .filter(u -> u.getRole().equals(role))
    .count();

int count = 0;
users.forEach(u -> count++);
// error: local variables referenced from a lambda expression
//        must be final or effectively final
```

In stream code a count or sum is the result of a terminal operation (`count()`, `sum()`, `reduce`), as in the [Sum](#sum) example.

## Common Operations

Each of the following operations is shown in imperative and in stream-based form.

### Filtering

```java
// Imperative
List<User> admins = new ArrayList<>();
for (User user : users) {
    if (user.isAdmin()) {
        admins.add(user);
    }
}

// Declarative
List<User> admins = users.stream()
    .filter(User::isAdmin)
    .toList();
```

### Mapping

```java
// Imperative
List<String> names = new ArrayList<>();
for (User user : users) {
    names.add(user.getName());
}

// Declarative
List<String> names = users.stream().map(User::getName).toList();
```

### All match

```java
// Imperative
boolean allAdmins = true;
for (User user : users) {
    if (!user.isAdmin()) {
        allAdmins = false;
        break;
    }
}

// Declarative
boolean allAdmins = users.stream().allMatch(User::isAdmin);
```

### Any match

```java
// Imperative
boolean anyAdmins = false;
for (User user : users) {
    if (user.isAdmin()) {
        anyAdmins = true;
        break;
    }
}

// Declarative
boolean anyAdmins = users.stream().anyMatch(User::isAdmin);
```

### Sum

```java
// Imperative
int sum = 0;
for (int i : numbers) {
    sum += i;
}

// Declarative
int sum = numbers.stream().reduce(0, Integer::sum);

// or an IntStream, which sums ints without boxing
int sum = numbers.stream().mapToInt(Integer::intValue).sum();

// or Collectors.summingInt()
int sum = numbers.stream()
    .collect(Collectors.summingInt(Integer::intValue));
```

### Grouping

```java
// Imperative
Map<String, List<User>> usersByRole = new HashMap<>();
for (User user : users) {
    usersByRole.computeIfAbsent(
      user.getRole(), k -> new ArrayList<>()
    ).add(user);
}

// Declarative
Map<String, List<User>> usersByRole = users.stream()
    .collect(Collectors.groupingBy(User::getRole));
```

## Related

- [[software/java/collections-and-records|Creating Collections and Data Types in Modern Java]]
- [[systems/databases/derived-data/ch10-batch-processing|Batch Processing Systems and MapReduce Fundamentals]]
