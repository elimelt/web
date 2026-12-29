// Six requests to one assistant, each built from the same parts in the order
// the reader chose. A prompt reuses its longest prefix that any earlier
// prompt has, in blocks of 16 tokens, always leaving one token to run.

export const BLOCK = 16;

export interface Part {
  id: string;
  label: string;
}

export const PARTS: Part[] = [
  { id: "clock", label: "time of day" },
  { id: "user", label: "user’s profile" },
  { id: "tools", label: "tool definitions" },
  { id: "history", label: "conversation so far" },
  { id: "rules", label: "instructions" },
  { id: "message", label: "new message" },
];

/** Tokens per part. Assumed sizes; a turn of history is one message and one answer. */
const SIZE = { clock: 12, user: 160, tools: 900, rules: 600, turn: 240, message: 40 };

/** Who asks, in order, and how many turns they already had. */
export const REQUESTS = [
  { user: "Ana", turn: 4 },
  { user: "Ben", turn: 2 },
  { user: "Ana", turn: 5 },
  { user: "Ben", turn: 3 },
  { user: "Ana", turn: 6 },
  { user: "Ana", turn: 7 },
];
/** Turns kept when the oldest are dropped. */
export const KEEP = 4;

type Span = { part: string; name: string; tokens: number };

function spans(part: string, r: number, trim: boolean): Span[] {
  const { user, turn } = REQUESTS[r];
  switch (part) {
    case "clock":
      return [{ part, name: `clock ${r}`, tokens: SIZE.clock }];
    case "user":
      return [{ part, name: `profile ${user}`, tokens: SIZE.user }];
    case "message":
      return [{ part, name: `message ${r}`, tokens: SIZE.message }];
    case "history": {
      const first = trim ? Math.max(0, turn - KEEP) : 0;
      return Array.from({ length: turn - first }, (_, i) => ({ part, name: `${user} turn ${first + i}`, tokens: SIZE.turn }));
    }
    default:
      return [{ part, name: part, tokens: part === "tools" ? SIZE.tools : SIZE.rules }];
  }
}

export interface Bar {
  user: string;
  /** Consecutive pieces of the prompt; a part is split where reuse ends. */
  pieces: { part: string; tokens: number; reused: boolean }[];
  reused: number;
  total: number;
}

export interface Outcome {
  bars: Bar[];
  computed: number;
  total: number;
}

export function serve(order: string[], trim: boolean): Outcome {
  const prompts = REQUESTS.map((_, r) => order.flatMap((p) => spans(p, r, trim)));
  const bars = prompts.map((prompt, r): Bar => {
    const total = prompt.reduce((s, x) => s + x.tokens, 0);
    let best = 0;
    for (const other of prompts.slice(0, r)) {
      let n = 0;
      for (let i = 0; i < prompt.length && i < other.length && prompt[i].name === other[i].name; i++) n += prompt[i].tokens;
      best = Math.max(best, n);
    }
    const reused = Math.floor(Math.min(best, total - 1) / BLOCK) * BLOCK;
    const pieces: Bar["pieces"] = [];
    let at = 0;
    for (const s of prompt) {
      const kept = Math.max(0, Math.min(s.tokens, reused - at));
      if (kept) pieces.push({ part: s.part, tokens: kept, reused: true });
      if (kept < s.tokens) pieces.push({ part: s.part, tokens: s.tokens - kept, reused: false });
      at += s.tokens;
    }
    return { user: REQUESTS[r].user, pieces, reused, total };
  });
  return { bars, computed: bars.reduce((s, b) => s + b.total - b.reused, 0), total: bars.reduce((s, b) => s + b.total, 0) };
}

export function permutations(ids: string[]): string[][] {
  if (ids.length < 2) return [ids];
  return ids.flatMap((x, i) => permutations([...ids.slice(0, i), ...ids.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/** The fewest tokens any order computes. The new message has to come last, as in a chat. */
export function least(trim: boolean): number {
  const free = PARTS.map((p) => p.id).filter((id) => id !== "message");
  return Math.min(...permutations(free).map((o) => serve([...o, "message"], trim).computed));
}

export function move(order: string[], id: string, to: number): string[] {
  const rest = order.filter((x) => x !== id);
  rest.splice(to, 0, id);
  return rest;
}
