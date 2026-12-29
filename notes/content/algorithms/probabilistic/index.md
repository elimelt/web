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
description: Which small structure answers which question about data too big to keep, how each answer can be wrong, and the notation and the day of 161 million Wikimedia page view records that the notes share.
sources:
  - title: Wikimedia, Pageviews dataset (file format and naming)
    url: https://wikitech.wikimedia.org/wiki/Analytics/Data_Lake/Traffic/Pageviews
    type: docs
---

Twelve KiB kept from a day of page views on Wikipedia and its sister sites can tell you how many different pages were read, usually to within 1%. They can't tell you which pages.

To count exactly, you have to recognize every page you've already seen. There were 61 million that day, with a page's mobile and desktop versions taken as two, and even at eight bytes of hash for each that comes to 488 MB.

The sketches and filters in this section are small because each keeps only what one kind of question needs. A sample keeps a few records whole instead, so it can still be asked something nobody had thought of when it was taken. Start from your question.

## Pick by question

| What you want to know | Read | How the answer can be off |
| --- | --- | --- |
| Is this key [[systems/databases/foundations/ch3-storage-and-retrieval\|on disk]], or can I skip the read? | [[algorithms/probabilistic/bloom-filters\|Bloom filters]] | Sometimes "maybe" for a key that isn't there, never "no" for one that is |
| The same, but keys get deleted? Or they never change, and the filter has to be smaller? | [[algorithms/probabilistic/cuckoo-quotient-xor-ribbon-filters\|Alternatives to Bloom filters]]: cuckoo and quotient for the first, xor and ribbon for the second | The same way, as long as you delete only keys that were added |
| How many different users came today? | [[algorithms/probabilistic/hyperloglog-count-min\|HyperLogLog]] | Too high or too low. With 12 KiB, two answers in three are within 0.8% |
| How often did this one come? | [[algorithms/probabilistic/hyperloglog-count-min\|Count-Min]], in the same note | Sometimes too high, never too low |
| Which few senders cause most of a router's traffic? | [[algorithms/probabilistic/heavy-hitters\|Heavy hitters]] | No sender above the cut-off is missed, but a smaller one can be listed |
| What is the 99th percentile latency across all servers? | [[algorithms/probabilistic/quantile-sketches\|Quantile sketches]] | You choose: milliseconds that are up to 1% off, say, or a value that may really be the 98th percentile |
| Which of these pages are near copies? | [[algorithms/probabilistic/minhash-lsh\|MinHash]] | Some similar pairs are missed, and some of the pairs it proposes aren't similar |
| What is the total for a group I'll only name tomorrow? | [[algorithms/probabilistic/stream-sampling\|Sampling from streams]] | Right on average, unreliable for a group with few records in the sample |
| How can many threads search a sorted set while one adds to it? | [[algorithms/probabilistic/skip-lists-treaps\|Skip lists and treaps]] | It can't. Every key is kept, and chance decides only how the keys are linked, and so how long a search takes |

Read Bloom filters before their alternatives. The other notes stand alone. If you're going to write a filter, HyperLogLog, Count-Min or MinHash yourself, begin with [[algorithms/probabilistic/hashing-for-sketches|Hashing for sketches]]: they all hash the key first, and a fast hash function can spoil the count.

## What "probably" refers to

A typical guarantee has two numbers: the answer is off by more than $\varepsilon$ with probability at most $\delta$. The error is a share of something, often of the true value or of the total count, so check which before you compare two sketches. For a filter, $\varepsilon$ is the chance that an absent key gets a "maybe".

The chance lies in the hash functions or samples that the structure draws, not in the data. So the guarantee holds for any input that was settled before the draw, however odd. It says nothing about keys picked by someone who knows the hash function, or who watches the count and sends only keys that don't raise it. The [[math/probability/probability-expectation-concentration|concentration bounds]] behind most of these proofs have a note of their own.

Some structures here draw nothing. Misra–Gries, Space-Saving, Greenwald–Khanna and DDSketch are deterministic, and their error bounds come without a $\delta$. The t-digest has no worst-case bound at all.

Most of the sketches can also be merged: build one per server with the same settings and the same hash functions, combine them, and the same guarantee covers all the data. Greenwald–Khanna has no known way to do this without growing, and the t-digest has no guarantee to keep.

Two Bloom filters combine into the one you'd have built from all their keys, so each needs room for all of them from the start. A filter filled at 10 bits per key lets through 0.8% of absent keys, and two of those joined let through [14%](sketch-experiments/bloom_merge.txt) ([script](sketch-experiments/bloom_merge.py)). Xor and ribbon filters can't be combined, because they are built from the whole set of keys at once, and a finished one can't give its keys back.

## The shared benchmark

Most measurements in these notes use one day of [Wikimedia page views](https://wikitech.wikimedia.org/wiki/Analytics/Data_Lake/Traffic/Pageviews): the 24 hourly files dated 4 March 2026, from a [public mirror](https://clickhouse-public-datasets.s3.amazonaws.com/wikistat/original/). A file's name gives the end of its hour in UTC, so the day starts at 23:00 on 3 March. MinHash uses crawled web pages instead, and the quantile sketches use web timings.

Each record is one page in one hour. This one says that the river Adige had three views on the mobile site of the Italian Wikipedia:

```text
it.m Adige 3 0
```

The last field once held the response size. A key is the site and the title together, so a page's mobile and desktop versions count as two keys. Wikimedia removes the spiders and bots that it can detect.

| Quantity | Value |
| --- | ---: |
| Records, one per key and hour | 160,961,718 |
| Distinct keys, $F_0$ | 60,974,808 |
| Views, $N$ | 445,961,446 |
| Most viewed key (Main Page, English desktop site) | 4,354,576 views, 0.98% of $N$ |
| Keys with exactly one view | 58.9% of keys, 8.1% of views |
| Views held by the top $10^3$, $10^5$ and $10^6$ keys | 9.1%, 32.6% and 57.3% |
| $\lVert a \rVert_2 / \lVert a \rVert_1$ | 0.0124 |

These figures come from [`shares.c`](sketch-experiments/shares.c) ([output](sketch-experiments/shares.txt)).

## Notation

| Symbol | Meaning |
| --- | --- |
| $[n]$ | The possible items, numbered $1$ to $n$ |
| $(i_t, c_t)$ | Update number $t$ of the stream: add $c_t$ to the count of item $i_t$. A plain list of items has $c_t = 1$ |
| cash register stream | One in which every $c_t > 0$ |
| turnstile stream | One in which $c_t$ may also be negative |
| $a_i$ | Final count of item $i$, the sum of its updates. The vector $a$ holds all $n$ of them |
| $\lVert a \rVert_1$, $\lVert a \rVert_2$ | $\sum_i \lvert a_i \rvert$ and $\sqrt{\sum_i a_i^2}$ |
| $N$ | The total count, $\lVert a \rVert_1$ in a cash register stream |
| $F_k$ | $\sum_i a_i^k$ over the items that occur, so $F_0$ counts distinct items and $F_2 = \lVert a \rVert_2^2$ |
| $(\varepsilon, \delta)$ | The estimate misses by more than $\varepsilon s$ with probability at most $\delta$. The scale $s$ is the true value for a relative error and usually $N$ for an additive one. For a filter, $\varepsilon$ is the share of absent keys let through |
| $h : [n] \to [w]$ | A hash function drawn at random from a family |
| $k$-wise independent | The hashes of any $k$ different keys are independent and uniform |
| $\ln$, $\lg$ | Logarithms to base $e$ and base 2 |
