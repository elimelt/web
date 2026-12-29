---
title: Algorithm Foundations
category: Algorithms
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Four puzzles, about a false proof, two programs, eight people who can't settle and an address book that loses a name, each with the note that solves it."
authors:
  - elimelt
  - claude-opus-5-5
---

Four puzzles, each with the note that solves it. Do the first two before you go on to the rest of **[[algorithms/index|Algorithms]]**, which uses induction and O without explaining them. The other two can wait until you need them.

1. *If every vertex of a graph has an edge, the graph is connected.* That is false, yet there is a tidy proof of it by induction. Which sentence of such a proof fails?

   **[[algorithms/foundations/induction|Proof by induction]]** finds it, and then shows how claiming more can make another proof easier.

2. Two programs both take 2,047 steps, one for *n* = 1,024 and the other for *n* = 10. Now double *n* in both. Which would you rather wait for?

   **[[algorithms/foundations/runtime|Running time]]** has these two programs and three more, and then O, Ω and Θ, with what each of them leaves out.

3. Four companies and four students are paired up. Two who would both rather have each other may go off together, and the two they leave behind pair up. Does this always end?

   **[[algorithms/foundations/stable-matching|Stable matching]]** shows that it may not, and gives a rule that does. It also says which side the rule favors, and who can gain by lying to it.

4. You erase *apple* from an address book, and now a search for *avocado* says that it isn't there, though it is. What did the erased line tell the search?

   **[[algorithms/foundations/hash-tables|Hash tables]]** answers that, and compares the ways to keep such a search honest, up to the SwissTable that Rust and Go have built in. Read it before **[[algorithms/probabilistic/index|Probabilistic data structures]]**.
