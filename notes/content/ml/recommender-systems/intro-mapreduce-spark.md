---
title: Distributed Computing for Data Mining
aliases:
  - recc-sys/intro-mapreduce-spark
category: Recommender Systems
tags:
  - data mining
  - distributed file systems
  - commodity hardware
  - mapreduce
  - hadoop
  - spark
  - batch-processing
date: 2024-03-26
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How MapReduce and Spark process datasets too large for one machine, and where recommender systems use them for feature generation, joins and large-scale preparation of training data.
sources:
  - title: Dean & Ghemawat (2004), MapReduce - Simplified Data Processing on Large Clusters
    url: https://static.googleusercontent.com/media/research.google.com/en//archive/mapreduce-osdi04.pdf
    type: paper
  - title: Zaharia et al. (2012), Resilient Distributed Datasets - A Fault-Tolerant Abstraction for In-Memory Cluster Computing
    url: https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia
    type: paper
  - title: HDFS Architecture
    url: https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html
    type: docs
  - title: Sculley et al. (2015), Hidden Technical Debt in Machine Learning Systems
    url: https://papers.nips.cc/paper_files/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html
    type: paper
---

The MapReduce paper of [Dean and Ghemawat (2004)](https://static.googleusercontent.com/media/research.google.com/en//archive/mapreduce-osdi04.pdf) and the resilient distributed datasets paper behind Spark ([Zaharia et al. 2012](https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia)) describe programming models, with their runtimes, for batch computation over datasets partitioned across a cluster of machines. In both, the program specifies only the transformations to apply. The runtime handles scheduling, data locality and recovery from machine failures.

Large recommender systems use such batch systems for log joins, feature aggregation, negative sampling, embedding preparation, and retraining at a scale that does not fit on one machine. Recommender papers often describe the model and omit the batch processing that produced its training table.

## The Setting

The data lives on clusters of hundreds or thousands of commodity machines. Failures are routine at that size, so jobs must survive them, and replicating data across machines provides durability. Network bandwidth is the second constraint, so computation is scheduled on or near the machines that hold the data.

Such systems have a storage layer, a distributed file system such as HDFS, and a computation layer, an execution model such as MapReduce or Spark.

## Distributed File Systems

[HDFS](https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html) is designed for very large files, write-once-read-many access (a closed file changes only by appends and truncates), and high-throughput streaming reads.

Files are split into blocks, typically 128 MB, and each block is replicated three times by default. One replica goes on the writer's rack and two on another rack, so losing a rack loses no block. A NameNode holds the metadata. Clients ask it for block locations and then read from the DataNodes directly.

Offline recommender jobs are mostly full scans that read logs or fact tables, aggregate them and write a new table. These scans are the streaming access that HDFS is designed for, and small random reads perform poorly on it.

## MapReduce

MapReduce is a programming pattern built around these logical steps:

1. map records into key-value pairs
2. group values by key (the shuffle)
3. reduce each key's values into an output

Because programs are restricted to these steps, the runtime can handle distribution. In Dean and Ghemawat's implementation, each map task runs on a machine holding a replica of its input when possible. It writes its output to local disk, partitioned among $R$ reducers by $\text{hash}(key) \bmod R$. Reducers fetch their partitions, sort by key, and write results to the distributed file system.

If a worker fails, its map tasks are rerun, completed ones included, since their output was on its disk. Finished reduce output already sits in the file system. A **combiner** pre-aggregates each map task's output before the shuffle; for sums and counts it is the reduce function itself.

### Example: Co-Occurrence Counts

An item-item co-watch job maps each user session to every unordered pair of distinct items in it, with count 1, shuffles by pair, and sums.

```python
from itertools import combinations

def map_session(items):
    for a, b in combinations(sorted(set(items)), 2):
        yield (a, b), 1

def reduce_pair(pair, counts):
    yield pair, sum(counts)
```

Sessions $\{A, B, C\}$, $\{A, B\}$ and $\{B, C\}$ yield five map records, which reduce to $(A,B) \to 2$, $(A,C) \to 1$, $(B,C) \to 2$.

The job has the structure of word count. Unlike word count, a session of $n$ distinct items emits $n(n-1)/2$ pairs, so one session of 1,000 items emits 499,500 records, as many as 83,250 four-item sessions. Pairs of popular items are also hot keys, each sent to a single reducer. A combiner shrinks the shuffle for hot pairs, and capping or subsampling long sessions bounds the quadratic growth.

## Spark

Spark replaces the fixed map-shuffle-reduce pipeline with a DAG of transformations over distributed datasets.

The core abstraction is the [resilient distributed dataset](https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia) (RDD), an immutable partitioned collection that records its lineage, the transformations that built it from stored data. If a partition is lost, Spark recomputes only that partition.

Transformations such as `map` and `filter` have narrow dependencies, meaning each parent partition feeds at most one child partition. Spark pipelines them on one node without materializing intermediate results. A join or group-by generally requires a shuffle, which splits the DAG into stages. As in MapReduce, shuffle output is written to disk.

Spark keeps a dataset in memory only when the program calls `persist()` or `cache()`; otherwise it [recomputes it](https://spark.apache.org/docs/latest/rdd-programming-guide.html#rdd-persistence) for each action. Caching helps iterative algorithms that rescan the same data, where the RDD paper reports Spark up to 20 times faster than Hadoop.

## Spark Versus Hadoop MapReduce

Recommender preprocessing is often multi-stage. A pipeline builds a table, joins it to another, filters, bucketizes and resamples, and then repeats. In Hadoop MapReduce each stage is a separate job that writes its full output to the replicated file system for the next to read. Spark runs the pipeline as one DAG, writing to disk only at shuffles and caching reused datasets.

For a single aggregation pass the two do nearly the same work. Feature pipelines, joins and sampling are rarely single-pass, so Spark is generally the better fit for recommender preprocessing.

## Where Recommender Teams Use This

Batch jobs in recommender systems:

- aggregate rolling user features
- build item popularity and freshness tables, co-occurrence tables and candidate pools
- compute training examples for retrieval and ranking
- sample negatives
- backfill delayed conversions or watch time
- export item embeddings into an ANN index

[Sculley et al.](https://papers.nips.cc/paper_files/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html) describe ML code as a small fraction of a production ML system, and data preparation as prone to become "a jungle of scrapes, joins, and sampling steps". A mistake there, such as joining a label that arrived after prediction time into a feature, changes what the model learns without touching model code.

## Related notes

- [[systems/distributed-systems/case-studies/bigtable|Bigtable, A Distributed Storage System for Structured Data]]
- [[systems/databases/distributed-data/preface|Scalable Distributed Data Systems]]

## Sources

- [Dean & Ghemawat (2004), MapReduce: Simplified Data Processing on Large Clusters](https://static.googleusercontent.com/media/research.google.com/en//archive/mapreduce-osdi04.pdf)
- [Zaharia et al. (2012), Resilient Distributed Datasets: A Fault-Tolerant Abstraction for In-Memory Cluster Computing](https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia)
- [HDFS Architecture](https://hadoop.apache.org/docs/stable/hadoop-project-dist/hadoop-hdfs/HdfsDesign.html)
- [Sculley et al. (2015), Hidden Technical Debt in Machine Learning Systems](https://papers.nips.cc/paper_files/paper/2015/hash/86df7dcfd896fcaf2674f757a2463eba-Abstract.html)
