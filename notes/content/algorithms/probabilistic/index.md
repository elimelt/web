---
title: Probabilistic Data Structures
category: Algorithms
tags:
  - sketches
date: 2026-11-15
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: "Notes on sketches, filters, samples and randomized search structures: a table of which structure answers which question and with what error, how the error guarantees are stated, and the shared Wikimedia page view benchmark and notation."
sources:
  - title: Wikimedia, Pageviews dataset (file format and naming)
    url: https://wikitech.wikimedia.org/wiki/Analytics/Data_Lake/Traffic/Pageviews
    type: docs
---

On 4 March 2026, 61 million different pages of Wikipedia and its sister sites were viewed, counting mobile and desktop versions separately. An exact count that stores an eight-byte hash of each page takes 488 MB. HyperLogLog, a sketch of 12 KiB, gives the count, usually to within 1%, but can't list the pages.

Sketches and filters are summaries of a data set, and they are small because each supports only one kind of question. A sample keeps a few whole records, so it can also answer questions chosen later.

<span id="pick-by-question"></span>

## Structures by task

| Task | Note | Possible error |
| --- | --- | --- |
| Skip the read if a key is not [[systems/databases/foundations/ch3-storage-and-retrieval\|on disk]] | [[algorithms/probabilistic/bloom-filters\|Bloom filters]] | Sometimes "maybe" for an absent key, never "no" for a present one |
| Test whether a key is present, with deletions | [[algorithms/probabilistic/cuckoo-quotient-xor-ribbon-filters\|Cuckoo and quotient filters]] | The same, as long as only keys that were added are deleted |
| Test whether a key is in a set that never changes, in less memory | [[algorithms/probabilistic/cuckoo-quotient-xor-ribbon-filters\|Xor and ribbon filters]], in the same note | The same |
| Count the different users of a day | [[algorithms/probabilistic/hyperloglog-count-min\|HyperLogLog]] | Too high or too low; with 12 KiB, two answers in three are within 0.8% |
| Count how often one item occurred | [[algorithms/probabilistic/hyperloglog-count-min#Count-Min adds up occurrences\|Count-Min]], in the same note | Sometimes too high, never too low |
| Find the few senders that cause most of a router's traffic | [[algorithms/probabilistic/heavy-hitters\|Heavy hitters]] | With enough counters, no sender above the threshold is missed, but a smaller one can be listed |
| Compute the 99th percentile latency across all servers | [[algorithms/probabilistic/quantile-sketches\|Quantile sketches]] | Depends on the sketch: a value up to 1% off, for example, or one that may really be the 98th percentile |
| Find pages that are near copies of each other | [[algorithms/probabilistic/minhash-lsh\|MinHash]] | Some similar pairs are missed, and some proposed pairs aren't similar |
| Estimate the total for a group that is chosen later | [[algorithms/probabilistic/stream-sampling\|Sampling from streams]] | Right on average, unreliable for a group with few records in the sample |
| Keep keys in order as they arrive, without rebalancing a tree | [[algorithms/probabilistic/skip-lists-treaps\|Skip lists and treaps]] | None. Randomness affects only how the keys are linked, and with it the search time |

Read Bloom filters before the other filters. The other notes stand alone. Filters, HyperLogLog, Count-Min and MinHash all hash the key first, and a weak hash function can make their results wrong. [[algorithms/probabilistic/hashing-for-sketches|Hashing for sketches]] covers how to choose one.

<span id="what-probably-refers-to"></span>

## Error guarantees

A typical guarantee has two numbers: the answer is off by more than $\varepsilon$ with probability at most $\delta$. The error is a share of some quantity, often the true value or the total count, and the errors of two sketches can be compared directly only if that quantity is the same. For a filter, $\varepsilon$ is the probability that an absent key gets a "maybe".

The probability is over the hash functions or samples that the structure draws. The guarantee holds for any input that was fixed before the draw, if the hash function is as random as the proof assumes. It does not cover an attacker who knows the hash function, or who observes the count and sends only keys that don't raise it. Most of the proofs use [[math/probability/probability-expectation-concentration|concentration bounds]].

Some of the structures are deterministic, and their error bounds have no $\delta$: Misra–Gries and Space-Saving, which find heavy hitters, and the quantile sketches Greenwald–Khanna and DDSketch. The t-digest, another quantile sketch, has no worst-case bound.

### Merging

Most of the sketches can be merged: if each server builds one with the same settings and hash functions, the combined sketch has the same guarantee for all the data. Greenwald–Khanna has no known way to do this without growing, and the t-digest has no guarantee to preserve.

Merged Bloom filters keep their error rate only if each was sized for all the servers' keys from the start. Joining two that are filled at 10 bits per key raises the share of absent keys let through from 0.8% to [14%](sketch-experiments/bloom_merge.txt) ([script](sketch-experiments/bloom_merge.py)). Xor and ribbon filters can't be merged, because building one requires the whole set of keys, which can't be recovered from finished filters.

## The shared benchmark

Most measurements use the 24 hourly files of [Wikimedia page views](https://wikitech.wikimedia.org/wiki/Analytics/Data_Lake/Traffic/Pageviews) dated 4 March 2026, from a [public mirror](https://clickhouse-public-datasets.s3.amazonaws.com/wikistat/original/). A file's name gives the end of its hour in UTC, so the day starts at 23:00 on 3 March. The MinHash note uses crawled web pages instead, and the one on quantile sketches uses web timings.

Each record is one page in one hour. This one holds three views of the page Adige on the mobile site of the Italian Wikipedia:

```text
it.m Adige 3 0
```

The last field formerly held the response size. A key is the site and the title together, here `it.m Adige`. Wikimedia removes the bots that it can detect.

| Quantity | Value |
| --- | ---: |
| Records, one per key and hour | 160,961,718 |
| Distinct keys, $F_0$ | 60,974,808 |
| Views, $N$ | 445,961,446 |
| Most viewed key (Main Page, English desktop site) | 4,354,576 views, 0.98% of $N$ |
| Keys with exactly one view | 58.9% of keys, 8.1% of views |
| Views held by the top $10^3$, $10^5$ and $10^6$ keys | 9.1%, 32.6% and 57.3% |
| $\lVert a \rVert_2 / \lVert a \rVert_1$ | 0.0124 |

These figures come from [`shares.c`](sketch-experiments/shares.c) ([output](sketch-experiments/shares.txt)). The last row, in the symbols [[#Notation|below]], sets the error of a [[algorithms/probabilistic/hyperloglog-count-min#Repeats, deletion and merging|Count Sketch]]. In one row of $w$ cells, the standard deviation of an estimated count is at most $\lVert a \rVert_2 / \sqrt{w}$, here $0.0124 N / \sqrt{w}$.

## Notation

The notes on HyperLogLog, Count-Min and heavy hitters use these symbols. In the others, which use some of them, $n$ is usually the number of keys or values stored, and the $\delta$ of a t-digest is a size setting.

| Symbol | Meaning |
| --- | --- |
| $(i_t, c_t)$ | Update number $t$ of the stream: add $c_t$ to the count of item $i_t$. A plain list of items has $c_t = 1$ |
| $a_i$ | Final count of item $i$, the sum of its updates. The vector $a$ has an entry for each of the $n$ possible items, $[n] = \{1, \dots, n\}$ |
| $\lVert a \rVert_1$, $\lVert a \rVert_2$ | $\sum_i \lvert a_i \rvert$ and $\sqrt{\sum_i a_i^2}$ |
| $N$ | The total count, equal to $\lVert a \rVert_1$ when no update is negative |
| $F_k$ | $\sum_i a_i^k$ over the items that occur, so $F_0$ counts distinct items and $F_2 = \lVert a \rVert_2^2$ |
| $(\varepsilon, \delta)$ | The estimate misses by more than $\varepsilon s$ with probability at most $\delta$. The scale $s$ is the true value for a relative error and usually $N$ for an additive one |
| $\lg$ | Logarithm to base 2 |
