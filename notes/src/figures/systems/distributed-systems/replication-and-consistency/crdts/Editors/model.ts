// Replicated text: what each phone sends, and what each ends up showing.
//
// Under "positions" an edit says where it happened by counting characters, and
// a phone applies it as it comes. Under the other two rules every character has
// a name and hangs on a neighbour's name. The text is a walk over that tree:
// - "left" (RGA): on the character it was typed after, highest name first.
// - "either" (Fugue, Weidner and Kleppmann, Algorithm 1): on the left neighbour,
//   or if that already has something after it, before the right neighbour.

export type Rule = "positions" | "left" | "either";
export interface Name {
  n: number;
  who: string;
}
/** One step at one phone, at a place the person there saw. */
export type Step = { ins: number; ch: string } | { del: number };
type Op =
  | { kind: "at"; step: Step }
  | { kind: "ins"; name: Name; ch: string; parent: string; side: "L" | "R" }
  | { kind: "del"; target: string; n: number };

export interface Cell {
  id: string;
  ch: string;
  who: string;
  gone: boolean;
  parent: string;
  side: "L" | "R";
}

const ROOT = "";
const key = (x: Name) => `${x.n}${x.who}`;
const byName = (a: Name, b: Name) => a.n - b.n || (a.who < b.who ? -1 : a.who > b.who ? 1 : 0);
const byWho = (a: Name, b: Name) => (a.who < b.who ? -1 : a.who > b.who ? 1 : a.n - b.n);

interface Node extends Cell {
  name: Name;
  L: Node[];
  R: Node[];
}

export class Copy {
  private root: Node = { id: ROOT, ch: "", who: "", gone: true, parent: ROOT, side: "R", name: { n: 0, who: "" }, L: [], R: [] };
  private nodes = new Map<string, Node>([[ROOT, this.root]]);
  private plain: Array<{ ch: string; who: string }> = [];
  private clock = 0;
  readonly who: string;
  readonly rule: Rule;
  constructor(who: string, rule: Rule) {
    this.who = who;
    this.rule = rule;
  }

  /** Every character in order, deleted ones included. */
  cells(): Cell[] {
    if (this.rule === "positions") return this.plain.map((c, i) => ({ id: String(i), ch: c.ch, who: c.who, gone: false, parent: ROOT, side: "R" }));
    const out: Node[] = [];
    // An explicit stack: a line typed forwards is one chain as deep as it is long.
    const todo: Array<{ node: Node; open: boolean }> = [{ node: this.root, open: true }];
    while (todo.length) {
      const { node, open } = todo.pop()!;
      if (!open) {
        if (node !== this.root) out.push(node);
        continue;
      }
      for (let i = node.R.length - 1; i >= 0; i--) todo.push({ node: node.R[i], open: true });
      todo.push({ node, open: false });
      for (let i = node.L.length - 1; i >= 0; i--) todo.push({ node: node.L[i], open: true });
    }
    return out;
  }
  text(): string {
    return this.cells().filter((c) => !c.gone).map((c) => c.ch).join("");
  }

  /** Makes a step here and returns what to send. */
  step(s: Step): Op {
    let op: Op;
    if (this.rule === "positions") op = { kind: "at", step: s };
    else {
      const all = this.cells();
      const shown = all.filter((c) => !c.gone);
      const n = this.clock + 1;
      if ("del" in s) op = { kind: "del", target: shown[s.del].id, n };
      else {
        const left = this.nodes.get(s.ins > 0 ? shown[s.ins - 1].id : ROOT)!;
        const under = this.rule === "either" && left.R.length > 0;
        // The right neighbour counts deleted characters too.
        const right = under ? all[left === this.root ? 0 : all.findIndex((c) => c.id === left.id) + 1] : null;
        op = { kind: "ins", name: { n, who: this.who }, ch: s.ch, parent: right ? right.id : left.id, side: right ? "L" : "R" };
      }
    }
    this.receive(op);
    return op;
  }

  receive(op: Op, from = this.who): void {
    if (op.kind === "at") {
      // A place past the end means the end, as an editor would have it.
      if ("del" in op.step) this.plain.splice(op.step.del, 1);
      else this.plain.splice(op.step.ins, 0, { ch: op.step.ch, who: from });
      return;
    }
    if (op.kind === "del") {
      this.clock = Math.max(this.clock, op.n);
      this.nodes.get(op.target)!.gone = true;
      return;
    }
    const id = key(op.name);
    if (this.nodes.has(id)) return;
    this.clock = Math.max(this.clock, op.name.n);
    const node: Node = { id, ch: op.ch, who: op.name.who, gone: false, parent: op.parent, side: op.side, name: op.name, L: [], R: [] };
    const beside = this.nodes.get(op.parent)![op.side];
    beside.push(node);
    beside.sort(this.rule === "left" ? (a, b) => byName(b.name, a.name) : (a, b) => byWho(a.name, b.name));
    this.nodes.set(id, node);
  }
}

export const PHONES = ["Iris", "Omar"] as const;
export type Phone = (typeof PHONES)[number];

/** Both phones hold base; each makes its steps alone; then each hears the other's, in order. */
export function merge(rule: Rule, base: string, steps: Record<Phone, Step[]>): Record<Phone, Copy> {
  const first = new Copy("0", rule);
  const typed = [...base].map((ch, i) => first.step({ ins: i, ch }));
  const copy = { Iris: new Copy("Iris", rule), Omar: new Copy("Omar", rule) };
  for (const p of PHONES) for (const op of typed) copy[p].receive(op, "0");
  const sent = { Iris: steps.Iris.map((s) => copy.Iris.step(s)), Omar: steps.Omar.map((s) => copy.Omar.step(s)) };
  for (const op of sent.Omar) copy.Iris.receive(op, "Omar");
  for (const op of sent.Iris) copy.Omar.receive(op, "Iris");
  return copy;
}

/** The text one phone shows before it hears from the other. */
export function alone(base: string, steps: Step[]): string {
  const t = [...base];
  for (const s of steps) "del" in s ? t.splice(s.del, 1) : t.splice(s.ins, 0, s.ch);
  return t.join("");
}

/** The steps that turn one text into the next: one change in one place, deleting first, then typing. */
export function typedBetween(before: string, after: string): Step[] {
  const a = [...before];
  const b = [...after];
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return [...a.slice(p, a.length - s).map(() => ({ del: p })), ...b.slice(p, b.length - s).map((ch, i) => ({ ins: p + i, ch }))];
}

const word = (at: number, w: string): Step[] => [...w].map((ch, i) => ({ ins: at + i, ch }));
export const BASE = "Meet at 6";
export const SCENES: Record<string, Record<Phone, Step[]>> = {
  // Omar types the 7 after the 6, then deletes the 6.
  meet: { Iris: word(8, "the cafe at "), Omar: [{ ins: 9, ch: "7" }, { del: 8 }] },
  // Omar deletes the 6 first.
  gap: { Iris: word(8, "the cafe at "), Omar: [{ del: 8 }, { ins: 8, ch: "7" }] },
  both: { Iris: [{ ins: 9, ch: "5" }, { del: 8 }], Omar: [{ ins: 9, ch: "7" }, { del: 8 }] },
  gone: { Iris: [...BASE].map(() => ({ del: 0 })), Omar: [{ ins: 9, ch: "7" }, { del: 8 }] },
};
