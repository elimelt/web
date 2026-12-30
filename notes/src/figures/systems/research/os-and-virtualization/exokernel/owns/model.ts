// Puts a program's owns() before the kernel printed in the text and keeps what
// it answered. No DOM: the worker, the build and the tests all run this file.

import { allocate, create, mayRead } from "../../../../../../../content/systems/research/os-and-virtualization/exokernel-experiments/kernel.js";

type Owns = (m: number[]) => number[];

export interface Step {
  /** What owns answered, one list per call. */
  answers: number[][];
  ok: boolean;
}
export interface Outcome {
  /** One step per question the kernel got to: create, allocate, read. */
  steps: Step[];
  error?: string;
}

/** Someone else's block, and the one the program asks for. */
export const THEIRS = 7;
export const MINE = 9;
const MOST = 200;

/** Copies the answer, so that what the kernel checked can't change under it. */
function plain(answer: unknown): number[] {
  if (!Array.isArray(answer)) throw new Error("owns must return a list of block numbers.");
  if (answer.length > MOST) throw new Error(`owns returned ${answer.length} blocks. The limit is ${MOST}.`);
  const list = Array.from(answer);
  const odd = list.find((b) => !Number.isInteger(b) || b < 1);
  if (odd !== undefined || list.includes(undefined)) throw new Error(`owns returned ${JSON.stringify(odd) ?? String(odd)}, which isn’t a block number.`);
  return list;
}

export function play(source: string): Outcome {
  const steps: Step[] = [];
  let answers: number[][] = [];
  try {
    const theirs = new Function(`"use strict";${source}\n;return owns;`)() as unknown;
    if (typeof theirs !== "function") throw new Error("The code must define a function called owns.");
    const owns: Owns = (m) => {
      const list = plain(theirs([...m]));
      answers.push(list);
      return list;
    };
    const done = (ok: boolean): boolean => {
      steps.push({ answers, ok });
      answers = [];
      return ok;
    };
    const zeros = Array<number>(9).fill(0);
    if (!done(create(owns, zeros))) return { steps };
    const m = allocate(owns, zeros, [[0, MINE]], MINE, new Set([MINE]));
    if (!done(m !== null)) return { steps };
    done(mayRead(owns, m as number[], THEIRS));
    return { steps };
  } catch (e) {
    if (e instanceof ReferenceError && /\bowns\b/.test(e.message)) return { steps, error: "The code must define a function called owns." };
    return { steps, error: e instanceof Error ? (e.name === "Error" ? e.message : `${e.name}: ${e.message}`) : String(e) };
  }
}
