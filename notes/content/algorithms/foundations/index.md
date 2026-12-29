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

Four puzzles, and the note that solves each. Try them before you follow the link.

1. *If every vertex of a graph has an edge, the graph is connected.* That is false, yet there is a tidy proof of it by induction. Where does such a proof go wrong?

   [[algorithms/foundations/induction|Proof by induction]] finds the sentence, and shows why claiming more can make a proof easier.

2. Two programs both take 2,047 steps, one on an input of 1,024 and the other on an input of 10. Now double both inputs. Which one would you rather be waiting for?

   [[algorithms/foundations/runtime|Running time and asymptotic notation]] has the two programs and three more, and then O, Ω and Θ, each with what it leaves out.

3. Four companies and four students are paired up, and any two who like each other better than their partners may leave together. Does everyone settle down in the end?

   [[algorithms/foundations/stable-matching|Stable matching]] shows that they may not, and gives a rule that always gets there. It also says which side the rule favors, and who can gain by lying to it.

4. You erase *apple* from an address book, and now *avocado* can't be found, though it is still in the book. What did you erase besides the name?

   [[algorithms/foundations/hash-tables|Hash tables]] answers that, and the later designs, up to the SwissTable that is in use today, turn out to be ways of putting it back.

Start with the first two, because the rest of the [[algorithms/index|algorithms notes]] use induction and O without explaining them. The other two can wait until you need them. Hash tables come before the [[algorithms/probabilistic/index|filters and sketches]].
