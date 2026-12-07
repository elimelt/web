// Tricolor concurrent marking on a small object graph, with no barrier, a
// Dijkstra-style insertion barrier or a Yuasa-style deletion (SATB) barrier.
// No DOM here: render.ts, client.ts and the tests all drive these functions.
//
// Model:
// - Roots R1 and R2 are greyed and pushed by the initial-mark pause, so marking
//   starts with them on the mark stack.
// - One marker step pops the top grey object, greys its white children
//   (pushing them) and blackens it. Scanning one object is atomic.
// - The mutator can add an edge u -> v only when u and v are both reachable
//   from the roots at that moment (it can only store a reference it can load),
//   delete any edge, or allocate a new object stored into a field of a
//   reachable object. Objects allocated during marking are black.
// - Barriers run on field writes while marking. Insertion: the stored target is
//   shaded grey if white. Deletion: the overwritten target is shaded grey if
//   white.
// - "Finish" runs the marker until the stack is empty, then sweeps every white
//   object.

export type Barrier = "none" | "insertion" | "deletion";
export type Color = "white" | "grey" | "black";

export interface Obj {
  id: string;
  x: number;
  y: number;
  root: boolean;
  slot: boolean; // allocation slot (absent until allocated)
  live: boolean; // present in the heap (allocated and not swept)
  color: Color;
  fields: (string | null)[];
}

export type Action =
  | { k: "mark" }
  | { k: "add"; u: string; v: string }
  | { k: "del"; u: string; v: string }
  | { k: "alloc"; u: string }
  | { k: "finish" };

export interface SweepResult {
  freed: string[];
  lost: string[]; // freed although reachable from the roots
  floating: string[]; // kept although unreachable
}

export interface State {
  barrier: Barrier;
  objs: Obj[];
  stack: string[];
  snapshot: string[]; // reachable when marking started
  phase: "marking" | "swept";
  message: string;
  sweep: SweepResult | null;
  script: number; // index of the next scripted action, or -1 when off script
}

export const FIELDS = 2;

// Layout in a 440 x 330 viewBox. Roots on the left, the garbage row at the bottom.
const LAYOUT: [string, number, number, (string | null)[], boolean?, boolean?][] = [
  ["R1", 46, 70, ["A", null], true],
  ["R2", 46, 200, ["B", null], true],
  ["A", 140, 42, ["D", null]],
  ["D", 230, 42, ["G", null]],
  ["G", 320, 42, [null, null]],
  ["B", 140, 185, ["C", "E"]],
  ["C", 230, 128, ["F", null]],
  ["F", 320, 128, [null, null]],
  ["E", 230, 225, ["H", null]],
  ["H", 320, 225, [null, null]],
  ["I", 140, 300, ["J", null]],
  ["J", 230, 300, ["K", null]],
  ["K", 320, 300, ["J", null]],
  ["L", 400, 300, [null, null]],
  ["N1", 400, 42, [null, null], false, true],
  ["N2", 400, 128, [null, null], false, true],
  ["N3", 400, 225, [null, null], false, true],
];

export const SCRIPTS: Record<string, { label: string; actions: Action[] }> = {
  "lost-object": {
    label: "The lost-object schedule",
    actions: [
      { k: "mark" },
      { k: "mark" },
      { k: "mark" },
      { k: "mark" },
      { k: "mark" },
      { k: "add", u: "A", v: "C" },
      { k: "del", u: "B", v: "C" },
      { k: "finish" },
    ],
  },
};

export function presetKey(p: unknown): string {
  return typeof p === "string" && p in SCRIPTS ? p : "lost-object";
}

export function barrierKey(b: unknown): Barrier {
  return b === "insertion" || b === "deletion" ? b : "none";
}

export const get = (s: State, id: string): Obj => {
  const o = s.objs.find((x) => x.id === id);
  if (!o) throw new Error(`no object ${id}`);
  return o;
};

/** Objects reachable from the roots over live objects' fields. */
export function reachable(s: State): Set<string> {
  const seen = new Set<string>();
  const todo = s.objs.filter((o) => o.root).map((o) => o.id);
  while (todo.length) {
    const id = todo.pop()!;
    if (seen.has(id)) continue;
    const o = get(s, id);
    if (!o.live) continue;
    seen.add(id);
    for (const f of o.fields) if (f) todo.push(f);
  }
  return seen;
}

export function fresh(barrier: Barrier, script = true): State {
  const objs: Obj[] = LAYOUT.map(([id, x, y, fields, root, slot]) => ({
    id,
    x,
    y,
    root: !!root,
    slot: !!slot,
    live: !slot,
    color: root ? "grey" : "white",
    fields: [...fields],
  }));
  const s: State = {
    barrier,
    objs,
    stack: ["R2", "R1"],
    snapshot: [],
    phase: "marking",
    message: "The initial-mark pause greyed the roots and pushed them on the mark stack.",
    sweep: null,
    script: script ? 0 : -1,
  };
  s.snapshot = [...reachable(s)].sort();
  return s;
}

function shade(s: State, id: string): boolean {
  const o = get(s, id);
  if (o.live && o.color === "white") {
    o.color = "grey";
    s.stack.push(id);
    return true;
  }
  return false;
}

export function markStep(s: State): boolean {
  if (s.phase !== "marking") return false;
  const id = s.stack.pop();
  if (!id) {
    s.message = "The mark stack is empty; marking can finish.";
    return false;
  }
  const o = get(s, id);
  const greyed: string[] = [];
  for (const f of o.fields) if (f && shade(s, f)) greyed.push(f);
  o.color = "black";
  s.message = `Marker scanned ${id}${greyed.length ? ` and greyed ${greyed.join(", ")}` : ""}; ${id} is black.`;
  return true;
}

export function hasEdge(s: State, u: string, v: string): boolean {
  return get(s, u).fields.includes(v);
}

/** Why the mutator cannot add u -> v, or null if it can. */
export function addProblem(s: State, u: string, v: string): string | null {
  if (s.phase !== "marking") return "The heap has been swept.";
  if (u === v) return "Self-edges are not modelled.";
  const ou = get(s, u);
  const ov = get(s, v);
  if (ov.root) return "Roots cannot be the target of a field.";
  if (hasEdge(s, u, v)) return `${u} already points to ${v}.`;
  const r = reachable(s);
  if (!r.has(u) || !r.has(v)) return `The mutator can only store references it can reach; ${!r.has(u) ? u : v} is unreachable.`;
  if (!ou.fields.includes(null)) return `${u} has no free field.`;
  return null;
}

export function addEdge(s: State, u: string, v: string): boolean {
  const p = addProblem(s, u, v);
  if (p) {
    s.message = p;
    return false;
  }
  const ou = get(s, u);
  ou.fields[ou.fields.indexOf(null)] = v;
  let note = "";
  if (s.barrier === "insertion" && shade(s, v)) note = `; the insertion barrier greyed ${v}`;
  s.message = `Mutator stored a reference to ${v} in ${u}${note}.`;
  return true;
}

export function deleteEdge(s: State, u: string, v: string): boolean {
  if (s.phase !== "marking" || !hasEdge(s, u, v)) return false;
  const ou = get(s, u);
  ou.fields[ou.fields.indexOf(v)] = null;
  let note = "";
  if (s.barrier === "deletion" && shade(s, v)) note = `; the deletion barrier greyed ${v}`;
  s.message = `Mutator overwrote ${u}'s reference to ${v} with null${note}.`;
  return true;
}

export function allocProblem(s: State, u: string): string | null {
  if (s.phase !== "marking") return "The heap has been swept.";
  if (!reachable(s).has(u)) return `${u} is unreachable.`;
  if (!get(s, u).fields.includes(null)) return `${u} has no free field.`;
  if (!s.objs.some((o) => o.slot && !o.live && o.color === "white")) return "No free allocation slot is left.";
  return null;
}

export function allocate(s: State, u: string): string | null {
  const p = allocProblem(s, u);
  if (p) {
    s.message = p;
    return null;
  }
  const n = s.objs.find((o) => o.slot && !o.live && o.color === "white")!;
  n.live = true;
  n.color = "black";
  const ou = get(s, u);
  ou.fields[ou.fields.indexOf(null)] = n.id;
  s.message = `Mutator allocated ${n.id} (black: allocated during marking) and stored it in ${u}.`;
  return n.id;
}

export function finish(s: State): SweepResult | null {
  if (s.phase !== "marking") return s.sweep;
  while (s.stack.length) markStep(s);
  const r = reachable(s);
  const freed: string[] = [];
  const floating: string[] = [];
  for (const o of s.objs) {
    if (!o.live || o.root) continue;
    if (o.color === "white") freed.push(o.id);
    else if (!r.has(o.id)) floating.push(o.id);
  }
  const lost = freed.filter((id) => r.has(id));
  for (const id of freed) get(s, id).live = false;
  s.phase = "swept";
  s.sweep = { freed, lost, floating };
  s.message = lost.length
    ? `Swept ${freed.join(", ")}. ${lost.join(" and ")} ${lost.length > 1 ? "were" : "was"} still reachable: the program now holds a dangling reference.`
    : `Swept ${freed.length ? freed.join(", ") : "nothing"}. Every reachable object survived.`;
  return s.sweep;
}

export function apply(s: State, a: Action): boolean {
  switch (a.k) {
    case "mark":
      return markStep(s);
    case "add":
      return addEdge(s, a.u, a.v);
    case "del":
      return deleteEdge(s, a.u, a.v);
    case "alloc":
      return allocate(s, a.u) !== null;
    case "finish":
      return finish(s) !== null;
  }
}

export function describe(a: Action): string {
  switch (a.k) {
    case "mark":
      return "marker step";
    case "add":
      return `mutator stores ${a.v} into ${a.u}`;
    case "del":
      return `mutator deletes ${a.u} → ${a.v}`;
    case "alloc":
      return `mutator allocates into ${a.u}`;
    case "finish":
      return "finish marking and sweep";
  }
}

/** Runs the next scripted action of the preset, if the state is still on script. */
export function scriptStep(s: State, preset: string): boolean {
  const acts = SCRIPTS[preset].actions;
  if (s.script < 0 || s.script >= acts.length) return false;
  const ok = apply(s, acts[s.script]);
  s.script = s.script + 1;
  return ok;
}

/** Applies a list of actions from a fresh state; used by the tests. */
export function run(barrier: Barrier, actions: Action[]): State {
  const s = fresh(barrier, false);
  for (const a of actions) apply(s, a);
  return s;
}
