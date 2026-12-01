---
title: Creating Collections and Data Types in Modern Java
aliases:
  - teaching/modern-java/collections-and-records
category: Software Engineering
tags:
  - java
  - collections
  - immutability
  - java records
date: 2024-12-08
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Fixed-size lists with Arrays.asList, unmodifiable collections with the Java 9 factory methods and the rules they enforce, and data types defined as records with validation and ordering.
sources:
  - title: "JEP 269: Convenience Factory Methods for Collections"
    url: https://openjdk.org/jeps/269
    type: docs
  - title: "JEP 395: Records"
    url: https://openjdk.org/jeps/395
    type: docs
  - title: "Java SE 21 API: Set (Unmodifiable Sets)"
    url: https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Set.html#unmodifiable
    type: docs
---

Java provides concise constructs for creating a collection whose elements are fixed at construction (`Arrays.asList` and the factory methods `List.of`, `Set.of` and `Map.of`) and for defining a data type that holds structured data (the `record` keyword).

Collections of fixed elements are frequently needed in tests and in implementations of algorithms. A conventional class for structured data requires a constructor, accessors and hand-written `toString`, `equals` and `hashCode` methods, which a record generates automatically. To my knowledge, the UW introductory series does not cover these features.

## Arrays.asList

`Arrays.asList` takes a variable number of arguments and returns a fixed-size list backed by an array. `add` and `remove` throw `UnsupportedOperationException`, but `set` is supported and writes through to the array. When an existing array is passed, the list and the array share storage, so a change to either is visible in the other. The list accepts `null` elements.

```java
List<Integer> list = Arrays.asList(1, 2, 3, 4, 5);

Integer[] arr = {1, 2, 3};
List<Integer> view = Arrays.asList(arr);
view.set(0, 9);   // arr is now {9, 2, 3}
view.add(4);      // UnsupportedOperationException
```

## Java 9+ Factory Methods

Java 9 introduced static factory methods on the `List`, `Set` and `Map` interfaces that create unmodifiable collections ([JEP 269](https://openjdk.org/jeps/269)):

```java
List<Integer> list = List.of(1, 2, 3, 4, 5);
Set<Integer> set = Set.of(1, 2, 3, 4, 5);
Map<Integer, String> map = Map.of(
  1, "one",
  2, "two",
  3, "three"
);
```

These collections are stricter than the list from `Arrays.asList`. The [Javadoc](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Set.html#unmodifiable) specifies the following rules.

- Every mutator, `set` included, throws `UnsupportedOperationException`. The restriction is shallow: if the elements are themselves mutable, their state can still change.
- `null` elements, keys and values are rejected with `NullPointerException`. On a `List.of` list, even `contains(null)` throws.
- `Set.of` and `Map.of` reject duplicate elements or keys with `IllegalArgumentException`, so `Set.of(1, 1)` fails at construction.
- The iteration order of `Set.of` and `Map.of` is unspecified. On OpenJDK 21, printing `Map.of(1, "one", 2, "two", 3, "three")` in two separate runs gave `{1=one, 2=two, 3=three}` and `{3=three, 1=one, 2=two}`, so a test should not depend on that order.

`Map.of` has overloads for up to 10 key-value pairs; `Map.ofEntries(Map.entry(k, v), ...)` accepts any number.

## Records

A record is a class whose state is a fixed list of components. Records shipped as a preview in Java 14 and became standard in Java 16 ([JEP 395](https://openjdk.org/jeps/395)). For each component the compiler generates a `private final` field and a public accessor of the same name (`x()`, not `getX()`). It also generates a canonical constructor taking every component, and `equals`, `hashCode` and `toString` defined in terms of the components. A record is implicitly final, cannot extend another class, and cannot declare instance fields beyond its components. The two declarations below are equivalent apart from the format of `toString`, which for the record prints `Point[x=1, y=2]`.

```java
// With classes
final class Point {
  private final int x;
  private final int y;

  Point(int x, int y) {
    this.x = x;
    this.y = y;
  }

  public int x() { return x; }
  public int y() { return y; }

  public String toString() {
    return String.format("(%d, %d)", x, y);
  }

  public boolean equals(Object o) {
    if (o == this) return true;
    if (!(o instanceof Point)) return false;
    Point p = (Point) o;
    return p.x == x && p.y == y;
  }

  public int hashCode() {
    return Objects.hash(x, y);
  }
}

// With records
record Point(int x, int y) {}
```

## Example: a playing card

Consider the representation of a card in a poker game. Written with the features of introductory Java, the class is as follows.

```java
enum Suit {
  HEARTS, DIAMONDS, CLUBS, SPADES
}

class Card {
  private final Suit suit;
  private final int rank;

  Card(Suit suit, int rank) {
    this.suit = suit;
    this.rank = rank;
  }

  public Suit getSuit() {
    return suit;
  }

  public int getRank() {
    return rank;
  }

  public String toString() {
    return String.format("%d of %s", rank, suit);
  }

  public boolean equals(Object o) {
    if (o == this) return true;
    if (!(o instanceof Card)) return false;
    Card c = (Card) o;
    return c.suit == suit && c.rank == rank;
  }

  public int hashCode() {
    return Objects.hash(suit, rank);
  }
}
```

A record defines the same type more concisely. Callers use `suit()` and `rank()` in place of the getters.

```java
record Card(Suit suit, int rank) {}
```

A record can also declare methods, static fields and a compact constructor, and implement interfaces. A compact constructor omits the parameter list and the field assignments, which the compiler adds after its body, so the body is the place to validate the components. The version below rejects ranks outside 1 to 13 and orders cards by rank, then by suit.

```java
record Card(Suit suit, int rank) implements Comparable<Card> {
  private static final Comparator<Card> ORDER =
    Comparator.comparingInt(Card::rank).thenComparing(Card::suit);

  Card {
    if (rank < 1 || rank > 13)
      throw new IllegalArgumentException("rank out of range: " + rank);
  }

  public int compareTo(Card other) {
    return ORDER.compare(this, other);
  }
}
```

The suit tiebreak keeps `compareTo` consistent with `equals`. If cards were compared by rank alone, the two of hearts and the two of spades would compare as equal, and a `TreeSet<Card>` would keep only one of them.

The following test sorts a list of cards and compares the result with the expected order.

```java
public static void main(String[] args) {
  var cards = List.of(
    new Card(Suit.CLUBS, 4),
    new Card(Suit.DIAMONDS, 3),
    new Card(Suit.HEARTS, 2),
    new Card(Suit.SPADES, 5)
  );

  var expected = List.of(
    new Card(Suit.HEARTS, 2),
    new Card(Suit.DIAMONDS, 3),
    new Card(Suit.CLUBS, 4),
    new Card(Suit.SPADES, 5)
  );

  var sorted = cards.stream()
    .sorted()
    .toList();

  assert sorted.equals(expected);
}
```

The stream produces a new sorted list; `Collections.sort(cards)` would throw `UnsupportedOperationException`, since `List.of` returns an unmodifiable list. The sort works because `Card` implements `Comparable`, and the equality check works because records generate `equals`. Run the program with `java -ea` so that the assertion is checked.

## Related

- [[software/java/lambdas-and-streams|Java Streams and Lambdas]]
- [[reference/cheatsheets/java-spring-boot/reference|Spring Boot Annotations]]
