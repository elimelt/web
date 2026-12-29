// What each idea in He et al. (2014) was worth: how much normalised entropy
// rises, in percent, when it is taken away. Where the paper gives a table, the
// rise is computed from the table's two entries.

export interface Idea {
  without: string;
  rise: number;
  /** As printed: the paper rounds some of these itself. */
  shown: string;
  source: string;
}

const from = (worse: number, better: number): number => (worse / better - 1) * 100;

export const IDEAS: Idea[] = [
  { without: "The worst learning-rate schedule", rise: 5, shown: "about 5%", source: "section 3.3" },
  { without: "No features from past behaviour", rise: from(100, 95.65), shown: "4.5%", source: "table 4" },
  { without: "The trees alone, no linear model", rise: from(100, 96.58), shown: "3.5%", source: "table 1" },
  { without: "The linear model alone, no trees", rise: from(99.43, 96.58), shown: "3.0%", source: "table 1" },
  { without: "A tenth of the data", rise: 1, shown: "about 1%", source: "section 6.1" },
  { without: "Training once a week, not every day", rise: 1, shown: "about 1%", source: "section 3.2" },
  { without: "No features of the moment", rise: from(96.32, 95.65), shown: "0.7%", source: "table 4" },
  { without: "1,000 trees, not 2,000", rise: 0.1, shown: "under 0.1%", source: "section 5.1" },
];
