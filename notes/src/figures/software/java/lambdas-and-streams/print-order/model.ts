// The printout of Laziness.java, and the order that would result if filter ran
// over the whole list before map started.

export const PRINTED = ["built", "filter dee", "filter bo", "map bo", "BO"];
export const BATCHED = ["built", "filter dee", "filter bo", "filter amy", "filter cy", "map bo", "map cy", "BO"];

export type Mark = "printed" | "never";

/** Which lines of the batched order the program prints. */
export const marks = (lines: string[]): Mark[] => lines.map((l) => (PRINTED.includes(l) ? "printed" : "never"));
