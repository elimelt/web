// The window with a piece cut out, and what Whisper tiny.en wrote for that cut.
// Nothing is computed here but the bookkeeping: the transcripts were recorded
// by padded-encoder-decoder-experiments/cuts.py, 49 cuts and the whole window.

import raw from "./data.json" with { type: "json" };

export interface Clip {
  /** What was said, as TIMIT spells it. */
  said: string;
  seconds: number;
  texts: string[];
  /** Index into texts for each cut, "after+end". */
  cuts: Record<string, number>;
  whole: number;
}
interface Data {
  stops: number[];
  sentences: number;
  /** For each cut, how many of all the sentences ran on. */
  ran: Record<string, number>;
  ranWhole: number;
  clips: Clip[];
}

export const data = raw as unknown as Data;
export const WINDOW = 1500;
export const STOPS = data.stops;
/** The decoder's limit. A transcript this long was stopped, it didn't end. */
export const LIMIT = 224;

export interface State {
  clip: number;
  /** Positions of padding kept after the sound and at the end, or the whole window. */
  after: number;
  end: number;
  whole: boolean;
}

export const FIRST: State = { clip: 0, after: 0, end: 0, whole: false };

/** What a button in the text asks for: "whole", or "after,end" with the recording's number behind it if the sentence is about one. */
export function asked(s: State, state: string): State {
  if (state === "whole") return { ...s, whole: true };
  const [after, end, clip = s.clip] = state.split(",").map(Number);
  return { clip, after, end, whole: false };
}

export const sound = (c: Clip): number => Math.ceil(c.seconds * 50 - 1e-9);

export interface Piece {
  kind: "sound" | "kept" | "cut";
  from: number;
  to: number;
}

export function pieces(s: State): Piece[] {
  const n = sound(data.clips[s.clip]);
  const a = s.whole ? WINDOW : n + s.after;
  const b = s.whole ? WINDOW : WINDOW - s.end;
  const all: Piece[] = [
    { kind: "sound", from: 0, to: n },
    { kind: "kept", from: n, to: a },
    { kind: "cut", from: a, to: b },
    { kind: "kept", from: b, to: WINDOW },
  ];
  return all.filter((p) => p.to > p.from);
}

export const keptPositions = (s: State): number => pieces(s).reduce((sum, p) => sum + (p.kind === "cut" ? 0 : p.to - p.from), 0);
export const ranOn = (s: State): number => (s.whole ? data.ranWhole : data.ran[`${s.after}+${s.end}`]);
export const transcript = (s: State): string => {
  const c = data.clips[s.clip];
  return c.texts[s.whole ? c.whole : c.cuts[`${s.after}+${s.end}`]];
};

const bare = (w: string): string => w.toLowerCase().replace(/[^a-z']/g, "");

/** The first telling and what comes after it, split where the opening three words come round again. */
export function split(text: string): { first: string; again: string; times: number } {
  const words = text.trim().split(/\s+/);
  const w = words.map(bare);
  const starts: number[] = [];
  for (let i = 3; i + 2 < w.length; i++) if (w[i] === w[0] && w[i + 1] === w[1] && w[i + 2] === w[2]) starts.push(i);
  if (!starts.length) return { first: words.join(" "), again: "", times: 1 };
  return { first: words.slice(0, starts[0]).join(" "), again: words.slice(starts[0]).join(" "), times: starts.length + 1 };
}
