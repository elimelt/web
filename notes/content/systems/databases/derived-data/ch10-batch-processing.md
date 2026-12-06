---
title: Batch Processing Systems and MapReduce Fundamentals
aliases:
  - designing-data-intensive-applications/part-3-derived-data/ch10-batch-processing
category: Database Systems
tags:
  - batch-processing
  - mapreduce
  - hadoop
  - distributed-filesystems
  - data-analysis
  - etl
  - streaming
  - throughput
date: 2023-12-23
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Chapter 10 of Designing Data-Intensive Applications, on batch processing with Unix tools, MapReduce on distributed filesystems, reduce-side and map-side joins, the outputs of batch workflows, and dataflow engines.
sources:
  - title: Designing Data-Intensive Applications, Martin Kleppmann
    url: https://dataintensive.net/
    type: book
  - title: Dean and Ghemawat (2004), MapReduce - Simplified Data Processing on Large Clusters
    url: https://www.usenix.org/legacy/events/osdi04/tech/full_papers/dean/dean_html/index.html
    type: paper
---

Chapter 10 of [Designing Data-Intensive Applications](https://dataintensive.net/), by Martin Kleppmann, treats batch processing: jobs that read a large, bounded input and write a derived output.

## Three kinds of systems

**Services** (online systems) handle requests from users or other services. Performance is measured in requests per second and response time.

**Batch processing** (offline systems) runs scheduled jobs that process accumulated data. Performance is measured in throughput.

**Stream processing** (near-real-time systems) sits between the two. A stream processor, like a batch job, consumes inputs and produces outputs, but it handles each event shortly after it occurs instead of waiting for a complete input.

## Batch processing with Unix tools

The chapter's first example analyzes a web server's access log, one line per request. In nginx's default log format the requested URL is the seventh field, so a pipeline that finds the five most frequently requested URLs is:

```bash
cat /var/log/nginx/access.log |  # read the log file
    awk '{print $7}' |           # extract the URL field
    sort |                       # sort the URLs
    uniq -c |                    # count adjacent duplicates
    sort -r -n |                 # sort numerically, descending
    head -n 5                    # take the top 5
```

The equivalent Python program is:

```python
from collections import Counter

with open('/var/log/nginx/access.log') as f:
    counts = Counter(line.split()[6] for line in f)
for url, count in counts.most_common(5):
    print(url, count)
```

The Python version keeps one hash-table entry per distinct URL, so its memory grows with the number of distinct URLs. When those do not fit in memory, the pipeline still works, because GNU `sort` writes sorted runs to temporary files and merges them. MapReduce applies the same sort-based approach across many machines.

## MapReduce and distributed filesystems

**[[ml/recommender-systems/intro-mapreduce-spark|MapReduce]]** ([Dean and Ghemawat, 2004](https://www.usenix.org/legacy/events/osdi04/tech/full_papers/dean/dean_html/index.html)) is a programming model for bulk processing across many machines. A job runs a user-defined map function in parallel over the input records, then a user-defined reduce function over the map output grouped by key.

**Hadoop** is an open source implementation of MapReduce, and it ships with **HDFS** (Hadoop Distributed Filesystem). HDFS stores large files for streaming access, optimized for throughput over latency, and follows the design of the [[systems/distributed-systems/case-studies/google-file-system|Google File System]]. Where it can, the scheduler runs each map task on a machine that stores a replica of its input.

As a single-node MapReduce job, the URL-counting pipeline has four steps:

1. Read the input logs and break them into records (lines)
2. Map: extract the URL from each record and emit a key-value pair `(URL, 1)`
3. Sort all key-value pairs by key
4. Reduce: sum the values for each URL

The multi-node version inserts a **shuffle**. Each map task partitions its output by `hash(key) mod R`, for `R` reduce tasks, and writes each partition to its local disk sorted by key. Reduce task `r` fetches partition `r` from every mapper and merges the sorted files. If `/home` hashes to partition 0 and each of two mappers emitted `(/home, 1)`, reducer 0 receives both pairs and emits `(/home, 2)`.

Chaining jobs so that one job's output is the next job's input is called a workflow; a scheduler such as Airflow starts each job once its inputs are complete.

```mermaid
flowchart LR
    subgraph Map[Map phase]
        S1[Input split 1] --> M1[Map task]
        S2[Input split 2] --> M2[Map task]
    end

    subgraph Reduce[Reduce phase]
        R1[Reduce task 1]
        R2[Reduce task 2]
    end

    M1 & M2 -->|"shuffle: partition by hash(key), sort"| R1
    M1 & M2 --> R2
    R1 --> O1[Output file 1]
    R2 --> O2[Output file 2]
```

## Joins in MapReduce

The chapter's running example joins a large log of user activity events with a smaller table of user profiles. The algorithms are distributed versions of the [[systems/databases/query-planning-and-joins|single-machine sort-merge and hash joins]].

### Reduce-side joins

In a reduce-side **sort-merge join**, mappers over both datasets emit records keyed by user id, so the shuffle brings all records for one user to the same reducer. A **secondary sort** puts the user record first, followed by that user's events, so the reducer holds one user record in memory at a time.

```python
#pseudocode to join event and user data by user_id
#this is JUST PSEUDOCODE, not actual MapReduce code

#user: { user_id, name, date_of_birth, ... }
map_user_data(user):
    emit_intermediate(user.user_id, ('user', user.date_of_birth))

#event: { user_id, event_type, ... }
map_events(event):
    emit_intermediate(event.user_id, ('event', event.event_type))

#values for one user_id: the user record first (secondary sort), then events
reduce_join(user_id, values):
    _, date_of_birth = values[0]
    for _, event_type in values[1:]:
        emit(user_id, { dob: date_of_birth, event: event_type })
```

**Group-by** uses the same machinery without a second dataset: map emits the grouping key, reduce aggregates each group.

```python
#pseudocode to group events by user_id
#this is JUST PSEUDOCODE, not actual MapReduce code

#event: { user_id, event_type, ... }
map_events(event):
    emit_intermediate(event.user_id, event.event_type)

#group: { user_id, [event_type, ...] }
reduce_group(user_id, values):
    emit(user_id, values)
```

**Skew** unbalances reducers. Every record for a key goes to one reducer, so if one user has a disproportionate share of events, that reducer finishes long after the others, and the job completes only when its slowest reducer does. Pig's [skewed join](https://pig.apache.org/docs/latest/perf.html) samples the input to find [[systems/distributed-systems/scaling/sharding|hot keys]], spreads each hot key's records over several reducers, and sends the matching records of the other input to all of them.

### Map-side joins

A **map-side join** performs the join in the mapper, which avoids the shuffle and its sort, but applies only when the inputs satisfy assumptions about their size or layout.

A **broadcast hash join** joins a large dataset with a small one by loading the small dataset into an in-memory hash table on every mapper. Pig calls this a replicated join, Hive a MapJoin. A small dataset that does not fit in memory can sit in a read-only index on local disk instead, where frequently accessed entries remain in the page cache.

```python
#pseudocode to join event and user data by user_id
#this is JUST PSEUDOCODE, not actual MapReduce code

#user: { user_id, name, date_of_birth, ... }
users = load_users()

#event: { user_id, event_type, ... }
map_events(event):
    user = users[event.user_id]
    emit(event.user_id, { dob: user.date_of_birth, event: event.event_type })
```

A **partitioned hash join** applies the same idea when both datasets are partitioned the same way, for example into ten partitions by the last digit of the user id. Mapper 3 reads the events whose user id ends in 3 and loads only the users whose id ends in 3, about a tenth of the user table. Hive calls these bucketed map joins. If both inputs are also sorted by the join key, a **map-side merge join** merges the two partitions in order without a hash table.

```python
#pseudocode to join event and user data by user_id
#this is JUST PSEUDOCODE, not actual MapReduce code

#user: { user_id, name, date_of_birth, ... }
users_partition = load_users_with(ENV.partition_key)

#event: { user_id, event_type, ... }
map_events(event):
    user = users_partition[event.user_id]
    emit(event.user_id, { dob: user.date_of_birth, event: event.event_type })
```

## Output of batch workflows

**Search indexes** were the original application of MapReduce at Google. In the MapReduce paper, map emits a `(word, document id)` pair for each word of each document, and reduce emits the sorted list of document ids for each word. When the documents change, the job reruns and replaces the index files.

```python
#pseudocode to build a search index
#this is JUST PSEUDOCODE, not actual MapReduce code

#document: { id, text, ... }
map_document(document):
    for word in tokenize(document.text):
        if word not in stop_words:
            emit_intermediate(word, document.id)

#index: { word, [document_id, ...] }
reduce_index(word, values):
    emit(word, sorted(values))
```

**Recommendation systems** compute their results in batch and serve them from a key-value store with low-latency lookups. Writing results into the production database one record at a time is slow, can overload it, and exposes partial output if the job fails. Instead, the job writes the store's data files to the distributed filesystem, and read-only serving nodes (Voldemort, for example) load them and switch over at once.

Because a job never modifies its input and replaces its output wholesale, a buggy job is undone by rerunning fixed code or reverting to the previous output.

## Beyond MapReduce

MapReduce writes every intermediate result to the replicated filesystem, even when the next job is its only reader, and each job waits for all of the previous one to finish. Dataflow engines such as [Spark](https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia), Tez and Flink run a whole workflow as one graph of operators. They sort only where an operator needs sorted input, keep intermediate data in memory or on local disk, and start an operator as soon as its input is ready. After a failure they recompute lost data from its inputs (Spark tracks each dataset's lineage), which requires deterministic operators.

## Sources

- [Designing Data-Intensive Applications](https://dataintensive.net/), Martin Kleppmann, chapter 10
- [MapReduce: Simplified Data Processing on Large Clusters](https://www.usenix.org/legacy/events/osdi04/tech/full_papers/dean/dean_html/index.html), Dean and Ghemawat, OSDI 2004
- [Apache Pig: Performance and Efficiency](https://pig.apache.org/docs/latest/perf.html)

## Related notes

- [[systems/databases/foundations/ch3-storage-and-retrieval|storage and retrieval]]
- [[systems/distributed-systems/case-studies/google-file-system|distributed file systems]]
- [[ml/recommender-systems/intro-mapreduce-spark|Distributed Computing for Data Mining]]
- [[systems/performance/streaming|Streaming Data]]
- [[reference/slides/system-design-interviews|System Design Interviews]]
