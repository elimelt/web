// Four sentences from the notes as they stood at commit 8f9993f9, each with a
// phrase that could become a link. The verdicts were given by hand for this
// page, by the three questions the pipeline keeps apart.

export interface Case {
  /** The note the sentence is in, and its address. */
  from: string;
  at: string;
  before: string;
  phrase: string;
  after: string;
  heading?: boolean;
  to: string;
  toAt: string;
  /** Does the phrase say where the link leads? Is that the right note? May a link stand here? */
  ok: { phrase: boolean; note: boolean; place: boolean };
  why: string;
}

const MAPREDUCE = { to: "Distributed Computing for Data Mining", toAt: "/ml/recommender-systems/intro-mapreduce-spark" };

export const CASES: Case[] = [
  {
    from: "Transactions",
    at: "/systems/databases/transactions-serializability-isolation",
    before: "",
    phrase: "Consistency",
    after: " means that application invariants are preserved.",
    to: "Distributed Systems Consistency Models",
    toAt: "/systems/distributed-systems/replication-and-consistency/consistency",
    ok: { phrase: true, note: false, place: true },
    why: "That note is about which values a replica may return. In this sentence the word means the C in ACID, a different concept.",
  },
  {
    from: "Stragglers",
    at: "/systems/scheduling/4-cluster-and-datacenter/stragglers-speculation-and-overload",
    before: "MapReduce copies whatever is still running near the end of a job … and a ",
    phrase: "task",
    after: " counts as done when either execution finishes.",
    ...MAPREDUCE,
    ok: { phrase: false, note: true, place: true },
    why: "“Task” does not say where the link leads. “MapReduce”, at the start of the sentence, does.",
  },
  {
    from: "Threads",
    at: "/systems/operating-systems/concurrency/4-concurrency-and-threads",
    before: "So does ",
    phrase: "MapReduce",
    after: ", which applies one function to every piece of a partitioned dataset.",
    ...MAPREDUCE,
    ok: { phrase: true, note: true, place: true },
    why: "The sentence had no link in that version.",
  },
  {
    from: "Batch processing",
    at: "/systems/databases/derived-data/ch10-batch-processing",
    before: "Beyond ",
    phrase: "MapReduce",
    after: "",
    heading: true,
    ...MAPREDUCE,
    ok: { phrase: true, note: true, place: false },
    why: "It is a heading. The text above it already links the word where it is first explained.",
  },
];

export const right = (c: Case): boolean => c.ok.phrase && c.ok.note && c.ok.place;
