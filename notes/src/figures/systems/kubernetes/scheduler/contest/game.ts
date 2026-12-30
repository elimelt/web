// What the replays and the boards filled by hand can show, without a page:
// which board is up, which pod is next, and what a press does.

import { ARRIVAL, PODS, RECORDED, before, decide, fits, hugeAt, node, refusals, run, type Places, type Reason, type Strategy } from "./model.ts";

export type View = "arrive" | "all" | "least" | "most";
export interface Replay { strategy: Strategy; order: number[]; places: Places; recorded: boolean; /** huge-1's place, when it was moved */ moved?: number }

export interface Game {
  view: View;
  /** the reader's two boards */
  mine: { arrive: Places; all: Places };
  /** in "all": the pod in hand */
  held: number | null;
  /** in a replay: the pod whose moment is shown, or null for the end */
  step: number | null;
  replay: Replay;
  /** in a replay's step: the node whose marks are read out beside the winner's */
  asked: string | null;
  /** the last node that refused, and why */
  refused: { node: string; why: Reason[]; pod: number } | null;
}

const none = (): Places => PODS.map(() => undefined);
export const recorded = (strategy: Strategy): Replay => ({ strategy, order: ARRIVAL, places: RECORDED[strategy], recorded: true });
export const reordered = (strategy: Strategy, place: number): Replay => ({ strategy, order: hugeAt(place), places: run(hugeAt(place), strategy), recorded: false, moved: place });

export const start = (view: View = "arrive"): Game => ({ view, mine: { arrive: none(), all: none() }, held: null, step: null, replay: recorded(view === "most" ? "MostAllocated" : "LeastAllocated"), asked: null, refused: null });

export const isReader = (g: Game): g is Game & { view: "arrive" | "all" } => g.view === "arrive" || g.view === "all";

/** The pod the next press on a node is about. */
export function current(g: Game): number | null {
  if (g.view === "arrive") {
    const i = g.mine.arrive.findIndex((p) => p === undefined);
    return i < 0 ? null : i;
  }
  if (g.view === "all") return g.held;
  return g.step === null ? null : g.replay.order[g.step];
}

/** The board to draw. A replay at a step shows the nodes as the scheduler found them. */
export function board(g: Game): Places {
  if (isReader(g)) return g.mine[g.view];
  return g.step === null ? g.replay.places : before(g.replay.places, g.replay.order, g.step);
}

export function put(g: Game, name: string): Game {
  const i = current(g);
  if (!isReader(g) || i === null) return g;
  const places = [...g.mine[g.view]];
  const why = refusals(PODS[i], node(name), places);
  if (why.length) return { ...g, refused: { node: name, why, pod: i } };
  places[i] = name;
  // As they arrive: a pod that fits nowhere waits, and the next one is up.
  if (g.view === "arrive") {
    for (let k = i + 1; k < PODS.length && !fits(PODS[k], places).length; k++) places[k] = null;
  }
  return { ...g, mine: { ...g.mine, [g.view]: places }, held: null, refused: null };
}

/** With all pods in view: takes a pod in hand, off its node if it has one. */
export function take(g: Game, i: number): Game {
  if (g.view !== "all") return g;
  const places = [...g.mine.all];
  places[i] = undefined;
  return { ...g, mine: { ...g.mine, all: places }, held: g.held === i ? null : i, refused: null };
}

export const again = (g: Game): Game => (isReader(g) ? { ...g, mine: { ...g.mine, [g.view]: none() }, held: null, refused: null } : g);

export function look(g: Game, view: View, replay?: Replay): Game {
  return { ...g, view, held: null, step: null, asked: null, refused: null, replay: replay ?? (view === "most" ? recorded("MostAllocated") : view === "least" ? recorded("LeastAllocated") : g.replay) };
}

/** A replay's step can be asked about a node, if that node was marked. */
export const canAsk = (g: Game, name: string): boolean =>
  !isReader(g) && g.step !== null && name in decide(PODS[g.replay.order[g.step]], board(g), g.replay.strategy).marks;
export const ask = (g: Game, name: string): Game => (canAsk(g, name) ? { ...g, asked: g.asked === name ? null : name } : g);

export const placed = (p: Places): number => p.filter(Boolean).length;
export const finished = (g: Game): boolean => isReader(g) && (g.view === "all" ? placed(g.mine.all) === PODS.length : current(g) === null);