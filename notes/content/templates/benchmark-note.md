---
title: Replace with benchmark title
category: Performance Engineering
tags:
  - benchmarks
date: 2026-07-31
authors:
  - elimelt
status: draft
description: State what was measured, under what setup, and why it matters.
sources:
  - title: Replace with external reference if any
    url: https://example.com
    type: docs
---

Before any heading, open with whatever gets a reader into the result fastest:
the effect being measured, the mechanism behind it, a number or the question
the benchmark answers. Keep only the sections below that this benchmark needs,
in the order that suits it. Do not outline the note or refer to it as "this
note"; see `notes/.notes/style-guide.md`.

## Setup

Record the hardware, software, compiler flags, dataset shape, and anything else
that changes the result.

## Workload

State what runs, what varies, and what stays fixed.

## Method

Spell out how the measurement was taken.

```bash
# Include the exact command when the run should be reproducible.
```

## Results

Put the measured result here. Use a table, figure, or both, and state the
findings that matter rather than re-reading the table cell by cell.

## Interpretation

Explain what the result means. Keep each claim tied to a number, code path, or
external source.

## Reproduction

Say how someone else can rerun the benchmark.

## Sources

- [Reference title](https://example.com)

## Related notes

- [[path/to/related-note|related note]]
