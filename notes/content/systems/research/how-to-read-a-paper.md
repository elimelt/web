---
title: How to Read a Paper
aliases:
  - systems-research/how-to-read-a-paper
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
description: Keshav's three-pass method for reading research papers, covering what each pass reads, how long it takes and what it should leave the reader able to do, plus his procedure for a literature survey.
sources:
  - title: How to Read a Paper (Keshav, ACM SIGCOMM CCR 37(3), 2007)
    url: https://web.stanford.edu/class/cs114/reading-keshav.pdf
    type: paper
---

[Keshav's "How to Read a Paper"](https://web.stanford.edu/class/cs114/reading-keshav.pdf) (ACM SIGCOMM Computer Communication Review, July 2007) describes a three-pass method for reading research papers. Each pass reads the paper in more depth than the previous one and ends with a decision about whether the next pass is worth its cost.

A reader gets a paper's outline in minutes and spends hours only on the papers that need them. I use it as the method behind my paper reviews.

## Problem

Keshav estimates that a typical researcher spends hundreds of hours a year reading papers: to review them, to keep current in a field, and to survey a new one. He calls efficient reading "a critical but rarely taught skill".

## The three-pass approach

```mermaid
flowchart TD
    P1[First pass, 5 to 10 minutes, title, abstract, intro, headings, conclusion, references]
    P1 --> D1{Worth a second pass?}
    D1 -->|no| OUT[Set the paper aside]
    D1 -->|yes| P2[Second pass, up to an hour, full read, skip proofs, annotate]
    P2 --> D2{Can you summarize it, with evidence, to someone else?}
    D2 -->|not yet| RE[Set it aside, read background first, or go on]
    D2 -->|yes, and full understanding is needed| P3[Third pass, about 1 to 5 hours, virtually re-implement the paper]
    style P1 fill:#e3f2fd,stroke:#1565c0
    style P2 fill:#e3f2fd,stroke:#1565c0
    style P3 fill:#e8f5e9,stroke:#2e7d32
```

### First pass

The first pass gives a general idea of the paper. It takes 5 to 10 minutes and has four steps:

1. Read the title, abstract and introduction carefully.
2. Read the section and sub-section headings, and nothing else of the body.
3. Read the conclusions.
4. Glance over the references and note which ones have already been read.

Afterwards the reader should be able to answer the five Cs:

- *Category*: What type of paper is this? A measurement paper, an analysis of an existing system, a description of a research prototype?
- *Context*: Which other papers is it related to? What theoretical bases were used to analyze the problem?
- *Correctness*: Do the assumptions appear to be valid?
- *Contributions*: What are the paper's main contributions?
- *Clarity*: Is the paper well written?

The reader stops here if the paper is not of interest, the background is lacking, or the assumptions look invalid. One pass is also adequate for a paper outside the reader's research area that may become relevant later.

Most reviewers and readers make only one pass, which gives writers a corollary. A reviewer who cannot get the gist from that pass will likely reject the paper, so its section titles should be coherent and its abstract concise and complete.

### Second pass

The second pass grasps the content of the paper but not its details. It takes up to an hour. The reader reads the whole paper with more care, skips details such as proofs, and writes down key points and comments in the margins. Figures deserve close attention: are the axes labeled, and do results carry error bars, so that the conclusions are statistically significant? Relevant unread references are marked for later.

Afterwards the reader should be able to summarize the main thrust of the paper, with supporting evidence, to someone else. This depth suits a paper that interests the reader but lies outside their speciality.

A second pass can still leave the reader lost. The cause may be unfamiliar terminology and acronyms, a proof or experimental technique the reader does not know, a poorly written paper with unsubstantiated assertions and many forward references, or fatigue. The reader then has three options:

- Set the paper aside, on the bet that its material will not be needed
- Return to it after reading background material
- Continue to the third pass regardless

### Third pass

The third pass aims at full understanding, the depth a reviewer needs, and takes about four or five hours for a beginner and about an hour for an experienced reader. The reader *virtually re-implements* the paper: making the same assumptions as the authors, they re-create the work and compare the re-creation with the paper. The differences expose the paper's innovations along with its hidden failings and assumptions. Along the way the reader challenges every assumption in every statement, notes presentation techniques worth reusing, and writes down ideas for future work.

Afterwards the reader should be able to reconstruct the structure of the paper from memory and identify its strong and weak points, in particular implicit assumptions, missing citations to relevant work, and potential problems with the experimental or analytical techniques.

## Literature surveys

A survey of a new field can mean reading tens of papers, and Keshav applies the passes to it in three steps.

1. Use an academic search engine with well-chosen keywords to find three to five recent papers in the area. Do one pass on each and read their related work sections. A recent survey paper, if one turns up, may be all that is needed.
2. Otherwise, look for citations and author names shared across those bibliographies. These identify the key papers and researchers. Download the key papers and set them aside, then check where the key researchers have published recently to identify the top conferences.
3. Recent proceedings of those conferences supply high-quality related work, which together with the papers from step 2 forms a first version of the survey. Make two passes through them. If they all cite a key paper missed earlier, obtain and read it, and iterate as necessary.

## Applying it to paper reviews

The [[systems/research/paper-review-template|Paper Review Template]] lines up with the passes. A first pass fills in *What is the Problem?* and decides whether the paper merits a review. *Summary*, *Key Insights* and *Summary of Key Results* come from a second pass. *Limitations/Weaknesses* and *Open Questions* draw on what the third pass looks for: implicit assumptions, missing related work and weak methodology.

## Sources

- S. Keshav, [How to Read a Paper](https://web.stanford.edu/class/cs114/reading-keshav.pdf), ACM SIGCOMM Computer Communication Review 37(3):83–84, July 2007.

## Related notes

- [[systems/research/paper-review-template|Paper Review Template]]
- [[systems/research/strong-inference|Strong Inference]]
