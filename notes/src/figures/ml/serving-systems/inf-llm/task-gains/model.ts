// The seven tasks of Table 1 in the InfLLM paper, for a model reading a
// cut-down input and for the same model with InfLLM.

import data from "../../../../../../content/ml/serving-systems/inf-llm-experiments/infinitebench.json" with { type: "json" };

export interface Row {
  task: string;
  cut: number;
  infllm: number;
}

const NAMES: Record<string, string> = {
  PassKey: "Find the pass key",
  Number: "Find the number",
  KV: "Look up a key",
  Choice: "Multiple choice",
  QA: "Answer a question",
  Sum: "Summarize",
  "Math.Find": "Search a list",
};

export const HIDDEN = 3;

export const rows = (model: "mistral" | "llama3"): Row[] =>
  data.tasks.map((t, i) => ({ task: NAMES[t]!, cut: data[model].cut.scores[i]!, infllm: data[model].infllm.scores[i]! }));

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** The part of the average gain that the first three tasks bring. */
export function shareOfGain(all: Row[]): number {
  const gain = (rs: Row[]): number => rs.reduce((s, r) => s + r.infllm - r.cut, 0);
  return gain(all.slice(0, HIDDEN)) / gain(all);
}
