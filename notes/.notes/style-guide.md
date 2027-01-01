# Note style guide

Notes are written in a dry, precise, technical register, close to a textbook
or a survey article. They use the field's own vocabulary. A sentence that is
plain but exact is preferred to one that is vivid. Say what the thing is, how
it works and what follows from it. A sentence stays only if a reader would lose
a fact, a reason or a step without it.

These rules apply to every note's prose, headings, figure captions and labels,
index pages, and to the frontmatter `description`. `prose.yml` encodes the same
rules for scripts, and `npm run prose -- <path>` reports what a script can find.
Where another guide disagrees with this one, this one wins.

Most rules below give a line that appeared in the notes and a rewrite.

## Structure

1. **No Purpose section, and no fixed opening.** A note opens with untitled
   paragraphs before its first heading. The first sentence is already about
   the subject. It may be a definition, the problem the subject solves, its
   main result, a measurement or a dated fact, whichever fits, and it states
   that directly. It is never a scene, a puzzle or a list of examples that
   the reader has to connect. Notes in one series should not all open the
   same way. The opening does not outline the note, since the headings do
   that.

   - Before (every note in a series): "A Linux Security Module (LSM) is a
     kernel component that ...", "Seccomp (secure computing mode) is a Linux
     mechanism by which ...", "A runtime monitor records ..."
   - After: "Every Kubernetes object carries a `metadata.resourceVersion`, a
     string such as `"228"`. ... the number has a precise meaning."

2. **The subject sets the shape.** Choose sections and their order for this
   subject, not from a template. A figure, a table, a "How this was
   measured" callout or a "Potentially interesting ideas" callout appears
   only when the note has something for it, and an idea already discussed
   in the body is not repeated in a callout. A figure is interactive only
   when acting on it teaches something a static figure would not; its
   controls and layout follow the subject, and it does not repeat the form
   of the figures in neighbouring notes.

   The variety comes from the subject. Notes do not differ by decoration,
   and none needs an unusual angle to be allowed to exist.

3. **No self-reference.** The text does not discuss itself: no "this note",
   "this section" or "the experiments below show". To point at another
   section, link its heading. Index pages may say "these notes".

   - Before: "Every policy in this note makes that decision from different
     information."
   - After: "Scheduling policies differ in the information available to them
     when they make this decision."

## Tone

4. **No theatrical framing.** No scene-setting openers, stories, characters,
   mysteries or suspects, and no dramatic vocabulary such as "forever",
   "ruins", "kills", "painful", "magic", "secretly" or "honestly".

   - Before (an index page): "A shuffle that isn't fair, a test that fails for
     no reason, a hash that repeats, an experiment that was looked at too
     often: each of these goes wrong in a way that can be worked out on
     paper."
   - After: "These notes cover probability for computer science: counting,
     conditional probability, random variables, concentration, estimation,
     Markov chains and differential privacy."
   - Before: "Five separate pieces of the kernel can cause that message or one
     like it, and none of them signs it."
   - After: "Five kernel checks can deny an `open` call: seccomp, directory
     permissions, name lookup, the file's mode and a security module. Three of
     them return the same error, `EACCES`."
   - Before: "One server, a queue of jobs, and one decision repeated forever:
     which job runs next."
   - After: "A single-server scheduling policy determines, whenever a job
     arrives or the server becomes free, which waiting job receives service."

5. **No human traits for jobs, systems or algorithms.** Programs do not want,
   know, care, refuse or suffer. Use the field's term: a policy is
   size-aware or size-oblivious; it does not "know" sizes. The field's own
   terms stay: a thread sleeps, a server replies, a process waits.

   - Before: "Slowdown puts a 10 ms job and a 10 minute job on the same
     footing: waiting one second ruins the first and doesn't register for the
     second."
   - After: "Slowdown normalizes response time by service time, so jobs whose
     sizes differ by orders of magnitude can be compared on one scale."

6. **Precise terms over informal metaphor.** Avoid "buys", "pays for", "wins",
   "beats", "cheap", "the catch" and "the trick" where a precise term exists:
   cost, overhead, latency, throughput, outperforms by a stated amount.

   Name a thing by its most common name, in titles, descriptions, headings,
   tags and addresses as in the text: "Bayes' theorem", not "Bayes' rule".

   - Before: "In serving it buys three things."
   - After: "Quantization reduces serving cost in three ways."

7. **No aphorisms or landing lines.** A paragraph ends on its last substantive
   statement, not on a summary line written to sound memorable.

   - Before: "RR is a policy for 'nobody waits forever', not 'the average job
     finishes early.'"
   - After: "Round robin bounds how long any job waits before it first
     receives service, at the cost of a higher mean response time than SRPT."

8. **State results; do not stage them.** No teasing or rhetorical questions,
   no "guess first", no challenge to the reader and no answer held back for a
   later paragraph. A question stands in the text only where it is the
   subject's own, such as an open problem or an exercise.

   - Before: "The third won't go." / "At 4 calls the formula is close, and at
     64 its guess is nearly eight times too high. What must have been true of
     the slow calls?"
   - After: "The third entry cannot be lost, because every majority includes a
     server that has it." / "At 64 calls the formula overestimates by a factor
     of eight, because slow calls cluster in the same pages."

9. **Headings name their subject.** A reader who sees only the headings should
   know what each section holds. Use the field's term, or a short plain claim.

   - Before: "Five suspects", "The last entry speaks for the rest",
     "Sixty-four Redis servers disagree", "How the log reached you"
   - After: "Checks on the open path", "The log matching property", "Measured
     fan-out latency on 64 Redis servers", "Selection effects in reported
     failures"

10. **Figures show their result.** The default state shows what the figure is
    for, and the caption or the sentence beside it says so. Controls let the
    reader vary the input; they are not a test. Name the control and what it
    changes: "At 64 calls per page, 47% of pages are slow."

## Links

Links to other notes stand in the text, at the word where a reader would want
what the other note explains: the mechanism that a sentence relies on, the
measurement behind a claim, or the question that it opens.

- Before, in a list at the end: "- `[[systems/operating-systems/memory/page-faults|page faults]]`"
- After, in the text: "Mapping avoids a system call and a copy per access, at
  the cost of a `[[systems/operating-systems/memory/page-faults|page fault on first touch]]`."

The link's words say what the reader gets, so "part 4" and "here" do not work.
Link a note once, where it matters most, and again only far from the first
place. A link that fits no sentence is left out; do not write a sentence to hold
one. A list of related notes is optional, holds at most three, and never repeats
a link that the text already has. Index pages are lists of links and may stay so.

`npm run catalog -- links unlinked` lists the notes that no other text leads to yet.

## Claims

11. **No unqualified generalities.** Words such as "usual", "always",
    "standard", "best", "hard to beat" and "by a wide margin" need a condition,
    a scope, a number or a citation.

    - Before: "Mean response time is the usual objective."
    - After: "Mean response time is a reasonable objective, and the one SRPT
      minimizes. A high percentile of response time measures the tail
      instead."

12. **No evaluative lists.** Replace "Good:" and "Bad:" bullets and words like
    "terrible" with the property and the condition under which it holds.

    - Before: "Bad: terrible interactive latency under mixed workloads"
    - After: "Under a mix of short and long jobs, a short job that arrives
      behind a long one waits for the long job's entire service time (the
      convoy effect)."

## Sentences

13. **No signposting and no colon reveals.** State the content directly
    instead of announcing it.

    - Before: "The catch is cost. Six transistors per bit eat die area fast."
    - After: "Each SRAM bit requires six transistors, so SRAM occupies far more
      die area per bit than DRAM."

14. **No "X, not Y" or "not just X" constructions** unless the contrast is
    itself the claim.

15. **No em dashes.** Use commas, parentheses, semicolons or separate
    sentences.

16. **Complete declarative sentences.** No fragments for effect. Give
    quantities instead of "a lot" or "much".

17. **Person.** "We" is acceptable in derivations, proofs and worked
    examples. "You" appears only in instructions for running code or using a
    figure, never to put the reader into a scene ("A test fails on your
    branch"). "I" appears only for the owner's own experience or reading
    context. A measurement an agent ran is reported impersonally ("the
    benchmark updated one ConfigMap 200 times"), never as "I measured".

18. **Rhythm.** Most sentences carry one idea, and long sentences are kept
    for ideas that need them; across a note, sentences average about 20 words
    or fewer. Paragraph length follows the content, and a one-sentence
    paragraph is fine. Plain does not mean dense: keep one step or idea to a
    paragraph, and give the reason next to the claim. Do not announce counts
    before lists ("for three reasons:", "in two places:"), close sections with
    a summary line, or chain clauses with "which", "so" and "therefore" when
    two sentences would read more clearly.

19. **Descriptions follow the same rules.**

    - Before: "...and the derivations and traces that make their tradeoffs
      memorable."
    - After: "FIFO, SJF, SRPT, round robin, FB and MLFQ: the objective each
      optimizes, the optimality results, and their behavior on the Azure
      Functions trace."

## Exceptions

Quoted source text, theorem and definition language, code and commands keep
their original wording. Personal essays under `content/thoughts/` are written
in the author's own voice and are exempt from the tone rules.
