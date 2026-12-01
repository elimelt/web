---
title: Strong Inference
aliases:
  - systems-research/strong-inference
category: Systems Research
tags:
  - meta
  - research
  - paper
  - review
date: 2025-01-06
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Review notes on Platt's Strong Inference, a method of structuring research around competing hypotheses and experiments designed to exclude them.
sources:
  - title: "Strong Inference, John R. Platt, Science 146 (1964)"
    url: https://pages.cs.wisc.edu/~markhill/science64_strong_inference.pdf
    type: paper
  - title: "The Replication of DNA in Escherichia coli, Meselson and Stahl, PNAS 44 (1958)"
    url: https://doi.org/10.1073/pnas.44.7.671
    type: paper
  - title: "The Weakness of Strong Inference, O'Donohue and Buchanan, Behavior and Philosophy 29 (2001)"
    url: https://cornerstone.lib.mnsu.edu/psyc_fac_pubs/37
    type: paper
---

Strong inference, in John R. Platt's 1964 paper in *Science*, is the systematic application of the scientific method in a repeated cycle: devise alternative hypotheses, devise an experiment whose possible outcomes each exclude some of them, carry out the experiment so as to get a clean result, and repeat on the hypotheses that remain. Platt argues that the fastest-moving fields of his time, molecular biology and high-energy physics, applied this cycle consistently.

Put plainly, an experiment is worth running when one of its outcomes would rule something out. A result that merely fits the favored hypothesis leaves every rival standing.

I keep these reading notes with [[systems/research/how-to-read-a-paper|How to Read a Paper]] as part of the method behind my paper reviews; both concern research conducted by explicit method.

## Citation

- [Strong Inference: Certain systematic methods of scientific thinking may produce much more rapid progress than others](https://pages.cs.wisc.edu/~markhill/science64_strong_inference.pdf), John R. Platt, *Science* 146(3642):347–353, 1964. [doi:10.1126/science.146.3642.347](https://doi.org/10.1126/science.146.3642.347)

## Problem

Platt opens by rejecting "a polite fiction that all science is equal". He finds the usual explanations for why some fields move faster, such as tractability of the subject, inadequate; the primary factor is method. Without explicit alternative hypotheses, the time between decisive experiments goes to busywork, and researchers become "method-oriented" rather than "problem-oriented".

## Main idea

Platt states the method as steps applied "to every problem in science, formally and explicitly and regularly":

1. **Devise alternative hypotheses.** Generate several competing explanations of the phenomenon.
2. **Devise a crucial experiment.** Design one or more experiments with alternative possible outcomes, each of which will, as nearly as possible, exclude one or more of the hypotheses.
3. **Carry out the experiment so as to get a clean result.**
4. **Recycle.** Form subhypotheses that refine the possibilities that remain, and repeat.

```mermaid
flowchart TD
    H[Devise alternative hypotheses]
    E[Devise a crucial experiment that can eliminate some of them]
    R[Carry out the experiment for a clean result]
    X[Exclude the hypotheses the result rules out]
    H --> E
    E --> R
    R --> X
    X -->|recycle on what survives| H
    style H fill:#e3f2fd,stroke:#1565c0
    style X fill:#f9d0d0,stroke:#c00
```

Each pass chooses a branch at one fork of what Platt, after Francis Bacon, calls the conditional inductive tree. He recommends spending a half hour or an hour a day on this analysis and writing the tree, the alternatives and the crucial experiments in a permanent notebook.

Platt condenses the method into one question:

> [!quote] The Question
> "But sir, what experiment could disprove your hypothesis?" Or, on hearing an experiment described: "But sir, what hypothesis does your experiment disprove?"

## Worked example: how DNA replicates

Platt cites the 1958 experiment of Meselson and Stahl, which showed that the two strands of the DNA double helix separate during replication. Three hypotheses were in play:

- **Conservative:** the parent duplex stays intact; the copy is entirely new.
- **Semiconservative:** the strands separate, and each daughter duplex has one old strand and one new strand.
- **Dispersive:** old and new material are interspersed along every strand.

The crucial experiment labeled the parent DNA by density. *E. coli* grew for many generations with heavy ¹⁵N as its only nitrogen source, then was moved to ordinary ¹⁴N. In a cesium chloride density gradient, DNA collects where its buoyant density matches the solution, so heavy, light and hybrid DNA form separate bands:

| Generations in ¹⁴N | Conservative | Semiconservative | Dispersive |
| --- | --- | --- | --- |
| 1 | heavy band and light band | one hybrid band | one hybrid band |
| 2 | heavy band and light band | hybrid and light bands, equal amounts | one band, lighter than hybrid |

After one generation the DNA formed a single hybrid band, which excludes the conservative hypothesis. After two generations it formed hybrid and light bands in equal amounts, which excludes the dispersive one. Every outcome the experiment could have produced would have excluded at least one hypothesis.

## Why it works

**Multiple hypotheses counter attachment.** Platt quotes T. C. Chamberlin's 1890 "method of multiple working hypotheses": a researcher with one hypothesis grows attached to it and presses the facts to fit it. Holding several turns a conflict between people, each with a ruling theory, into a conflict between ideas.

**Exclusion is the secure step.** Following Karl Popper, Platt holds that science advances only by disproof: "Any conclusion that is not an exclusion is insecure and must be rechecked." A crucial experiment is designed so that its result is informative whichever way it comes out.

**The cycle is the shortest path.** For exploring the unknown, Platt writes, "there is no faster method; this is the minimum sequence of steps." Steps 1 and 2 carry the difficulty: they are inventions "which must be cleverly chosen" so that hypothesis, experiment, outcome and exclusion form a rigorous syllogism. If the hypotheses omit the true explanation, the cycle excludes alternatives without converging on it.

The same discipline applies to systems measurement. A latency regression fits many explanations at once (lock contention, cache misses, a changed workload). Rerunning on one thread is a crucial experiment, since a regression that persists excludes contention; another profile of the same run excludes nothing. See [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and Benchmarking]] for recording such experiments.

> [!note]- Criticism of Platt's historical claim
> O'Donohue and Buchanan ([2001](https://cornerstone.lib.mnsu.edu/psyc_fac_pubs/37)) argue that Platt never shows that the fast-moving fields used strong inference more than the slow ones, and that closer readings of his case studies do not show the method in use. They add that the set of alternative hypotheses can never be enumerated completely, and that by the Duhem–Quine thesis a "crucial" experiment excludes a hypothesis only together with the auxiliary assumptions used to derive its prediction. These points weaken the paper's account of why fields progress; they leave the cycle useful as a test of whether a planned experiment can rule anything out.

## Sources

- [Strong Inference](https://pages.cs.wisc.edu/~markhill/science64_strong_inference.pdf), Platt, 1964.
- [The Replication of DNA in *Escherichia coli*](https://doi.org/10.1073/pnas.44.7.671), Meselson and Stahl, *PNAS*, 1958.
- [The Weakness of Strong Inference](https://cornerstone.lib.mnsu.edu/psyc_fac_pubs/37), O'Donohue and Buchanan, *Behavior and Philosophy*, 2001.

## Related notes

- [[systems/research/how-to-read-a-paper|How to Read a Paper]]
- [[systems/research/paper-review-template|Paper Review Template]]
- [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and Benchmarking in Computer Architecture]]
