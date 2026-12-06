---
title: Data Models and Relationships in Database Systems
aliases:
  - designing-data-intensive-applications/part-1-foundations-of-data-systems/ch2-data-models-and-query-languages
category: Database Systems
tags:
  - relational-databases
  - document-databases
  - graph-databases
  - data-modeling
  - query-languages
  - mapreduce
  - distributed-storage
date: 2023-12-19
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 2 of Designing Data-Intensive Applications on the relational, document, and graph data models, how each represents relationships between records, schema-on-read versus schema-on-write, data locality, and declarative versus MapReduce-style querying.
sources:
  - title: Designing Data-Intensive Applications, Martin Kleppmann
    url: https://dataintensive.net/
    type: book
  - title: Map-Reduce, MongoDB Manual
    url: https://www.mongodb.com/docs/manual/core/map-reduce/
    type: docs
---

A data model specifies the structures in which an application's data is stored and the operations by which it is queried. Chapter 2 of [Designing Data-Intensive Applications](https://dataintensive.net/) by Martin Kleppmann compares the relational, document, and graph data models, which differ chiefly in how they represent relationships between records.

The document model offers schema flexibility, storage locality, and a closer match to some applications' data structures. The relational model offers better support for joins and for many-to-one and many-to-many relationships.

## The relational and document models

The relational model organizes data into tables of rows queried with SQL. The document model, common in NoSQL databases, stores self-contained documents, usually as JSON.

The translation required between in-memory objects and relational tables is called the impedance mismatch. Object-relational mapping (ORM) layers such as Hibernate reduce the code it needs. A JSON document has the same nesting as a tree of objects, so it reduces the mismatch for such data. The models have since converged. PostgreSQL and MySQL query JSON columns inside a row, and some document databases support joins.

## Relationships

A one-to-many relationship, such as a user's orders, is a foreign key in SQL and usually a nested array in a document, which loads the whole tree in one read.

```sql
CREATE TABLE users (
    user_id INT PRIMARY KEY,
    username VARCHAR(200) UNIQUE
);

CREATE TABLE orders (
    order_id INT PRIMARY KEY,
    user_id INT REFERENCES users (user_id),
    total_cents INT
);
```

```json
{
  "user_id": 1,
  "username": "martin",
  "orders": [
    { "order_id": 1, "total_cents": 2500 },
    { "order_id": 2, "total_cents": 900 }
  ]
}
```

In a many-to-one relationship, many records refer to one shared entity, such as many users living in one region. Storing a `region_id` instead of the text "Greater Seattle Area" is normalization. The id has no meaning to humans, so it never needs to change, while text copied into many records must be updated in every copy. Resolving the id requires a join.

In SQL a many-to-many relationship is represented by a join table:

```sql
CREATE TABLE groups (
    group_id INT PRIMARY KEY,
    group_name VARCHAR(200) UNIQUE
);

CREATE TABLE user_groups (
    user_id INT REFERENCES users (user_id),
    group_id INT REFERENCES groups (group_id),
    PRIMARY KEY (user_id, group_id)
);
```

A relational database answers queries across this relationship with joins:

```sql
SELECT users.* FROM users
JOIN user_groups USING (user_id)
JOIN groups USING (group_id)
WHERE group_name = 'devops';
```

Document databases have weak or no support for joins. A document can hold an array of `group_ids` and leave the join to application code, or it can denormalize by copying the group data into each user document:

```json
{
  "user_id": 1,
  "username": "martin",
  "groups": [
    { "group_id": 1, "group_name": "devops" },
    { "group_id": 2, "group_name": "dba" }
  ]
}
```

> [!warning] Denormalization shifts work to writes
> Copying `group_name` into each document makes reads self-contained, but now every rename must update every document holding a copy, and the application is responsible for keeping the copies consistent.

## Schema flexibility

Relational databases are schema-on-write: a schema is declared first, and only conforming data can be written. Most document databases are schema-on-read: nothing is enforced at write time, and the reading code interprets the structure it finds, much as in dynamic type checking. To split a `name` field into `first_name`, a document application handles old documents when it reads them:

```js
if (user && user.name && !user.first_name) {
  // documents written before the change have no first_name
  user.first_name = user.name.split(" ")[0];
}
```

A relational database migrates the stored data instead:

```sql
ALTER TABLE users ADD COLUMN first_name text;
UPDATE users SET first_name = split_part(name, ' ', 1); -- PostgreSQL
```

Schema-on-read suits collections whose items do not share one structure, for example data whose structure is set by external systems.

## Data locality

A document is stored as one contiguous encoding, so reading a whole document takes one lookup instead of one per table. The database must load the entire document even when the query needs a small part of it, and an update that changes the encoded size usually rewrites all of it, so Kleppmann recommends keeping documents small.

Google Spanner obtains locality in a relational schema by interleaving child rows within a parent table, and column-family databases such as [[systems/distributed-systems/case-studies/bigtable|Bigtable]], HBase, and Cassandra group columns that are read together.

## Choosing a data model

If the data is a tree of one-to-many relationships that is usually loaded all at once, the document model fits it. If many-to-many relationships dominate, the relational model handles them with joins, and highly interconnected data fits a graph model best.

## Declarative queries

SQL is declarative: a query states the conditions the result must satisfy, and the optimizer chooses indexes, join order, and parallelism. In the network (CODASYL) databases of the 1970s, a query instead followed an access path of pointers chosen by the programmer. A declarative query can use a new index, or a faster version of the database, without being rewritten.

[[ml/recommender-systems/intro-mapreduce-spark|MapReduce]], popularized by Google, is a programming model for bulk processing across many machines. The map function is called once per input document and emits key-value pairs; the values are grouped by key, and the reduce function collapses each group into a result. Both must be pure functions, so the database can run them anywhere, in any order, and rerun them after a failure.

MongoDB and CouchDB exposed a limited form of MapReduce for reading batches of documents. Its JavaScript functions are opaque to a query optimizer, and MongoDB later added the declarative aggregation pipeline; since MongoDB 5.0 [map-reduce is deprecated](https://www.mongodb.com/docs/manual/core/map-reduce/) in its favor. The same monthly aggregation is written below in SQL, in MongoDB's mapReduce, and in the pipeline:

```sql
SELECT date_trunc('month', observation_timestamp) AS observation_month,
       sum(num_animals) AS total_animals
FROM observations
WHERE family = 'Sharks'
GROUP BY observation_month;
```

```js
db.observations.mapReduce(
  function map() {
    var year = this.observationTimestamp.getFullYear();
    var month = this.observationTimestamp.getMonth() + 1;
    emit(year + "-" + month, this.numAnimals);
  },
  function reduce(key, values) {
    return Array.sum(values);
  },
  {
    query: { family: "Sharks" },   // filter applied before map
    out: "monthlySharkReport"
  }
);
```

```js
db.observations.aggregate([
  { $match: { family: "Sharks" } },
  { $group: {
      _id: {
        year: { $year: "$observationTimestamp" },
        month: { $month: "$observationTimestamp" }
      },
      totalAnimals: { $sum: "$numAnimals" }
  } }
]);
```

## Property graphs

Each vertex consists of:

- A unique identifier
- A set of outgoing edges
- A set of incoming edges
- A collection of properties (key-value pairs)

Each edge consists of:

- A unique identifier
- The vertex at which the edge starts (the tail vertex)
- The vertex at which the edge ends (the head vertex)
- A label describing the kind of relationship between the two vertices
- A collection of properties (key-value pairs)

Conceptually the model fits in two relational tables:

```sql
CREATE TABLE vertices (
    vertex_id integer PRIMARY KEY,
    properties json
);

CREATE TABLE edges (
    edge_id integer PRIMARY KEY,
    tail_vertex integer REFERENCES vertices (vertex_id),
    head_vertex integer REFERENCES vertices (vertex_id),
    label text,
    properties json
);

CREATE INDEX edges_tails ON edges (tail_vertex);
CREATE INDEX edges_heads ON edges (head_vertex);
```

SQL queries over this encoding are verbose because the number of joins in a traversal is not known in advance. Kleppmann's example finds people born in the United States who live in Europe, where a birthplace may be a city within a state within a country. In Cypher, `:WITHIN*0..` follows zero or more `WITHIN` edges:

```cypher
MATCH
  (person) -[:BORN_IN]-> () -[:WITHIN*0..]->
      (:Location {name: 'United States'}),
  (person) -[:LIVES_IN]-> () -[:WITHIN*0..]->
      (:Location {name: 'Europe'})
RETURN person.name
```

In SQL each variable-length path becomes a recursive common table expression. The one below collects every location within the United States; the book's full SQL query takes 29 lines.

```sql
WITH RECURSIVE in_usa(vertex_id) AS (
    SELECT vertex_id FROM vertices
    WHERE properties ->> 'name' = 'United States'
  UNION
    SELECT edges.tail_vertex FROM edges
    JOIN in_usa ON edges.head_vertex = in_usa.vertex_id
    WHERE edges.label = 'within'
)
SELECT vertex_id FROM in_usa;
```

## Triple-stores and SPARQL

A triple-store holds statements of the form `(subject, predicate, object)`. The subject is a vertex. If the object is a primitive value such as a string, the predicate and object form a property of the subject; if the object is another vertex, the predicate labels an edge. The model is thus equivalent to a property graph. SPARQL queries triple-stores that use the RDF data model; Cypher borrowed its pattern matching from SPARQL, so the two look similar.

## Sources

- [Designing Data-Intensive Applications](https://dataintensive.net/), Martin Kleppmann, chapter 2
- [Map-Reduce](https://www.mongodb.com/docs/manual/core/map-reduce/), MongoDB manual (deprecation since 5.0)

## Related notes

- [[systems/databases/foundations/ch1-reliable-scalable-and-maintainable-applications|reliable, scalable systems]]
- [[systems/databases/foundations/ch3-storage-and-retrieval|storage and retrieval]]
- [[ml/recommender-systems/intro-mapreduce-spark|Distributed Computing for Data Mining]]
- [[reference/slides/system-design-interviews|System Design Interviews]]
- [[systems/distributed-systems/case-studies/bigtable|Bigtable, A Distributed Storage System for Structured Data]]
- [[reference/slides/system-design|Patterns for Scalability and Reliability in Systems]]
