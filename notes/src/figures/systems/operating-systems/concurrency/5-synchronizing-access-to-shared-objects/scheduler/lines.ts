// The reference for the game's model: a separate search that runs single lines instead of whole turns, in
// every order. It also lets a signal wake any sleeper, and can wake sleepers for no reason.

export type Code = { put: string[]; take: string[] };

export const CODE: Record<string, Code> = {
  while: { put: ["lock", "while full removed", "put", "signal added", "unlock"], take: ["lock", "while empty added", "take", "signal removed", "unlock"] },
  if: { put: ["lock", "while full removed", "put", "signal added", "unlock"], take: ["lock", "if empty added", "take", "signal removed", "unlock"] },
  split: { put: ["lock", "while full removed", "put", "signal added", "unlock"], take: ["lock", "apart empty added", "take", "signal removed", "unlock"] },
  bell: { put: ["lock", "while full changed", "put", "signal changed", "unlock"], take: ["lock", "while empty changed", "take", "signal changed", "unlock"] },
  broadcast: { put: ["lock", "while full changed", "put", "broadcast changed", "unlock"], take: ["lock", "while empty changed", "take", "broadcast changed", "unlock"] },
  signalAfterUnlock: { put: ["lock", "while full removed", "put", "unlock", "signal added"], take: ["lock", "while empty added", "take", "unlock", "signal removed"] },
};

interface T { pc: number; mode: "run" | "asleep" | "relock" | "between"; left: number }
interface S { lock: number; n: number; put: number; t: T[]; }

export function search(code: Code, { puts = [2], takes = [1, 1], room = 1, spurious = false } = {}): { ok: boolean; states: number } {
  const all = [...puts, ...takes];
  const lines = (i: number) => (i < puts.length ? code.put : code.take);
  const first: S = { lock: -1, n: 0, put: 0, t: all.map((left) => ({ pc: 0, mode: "run", left })) };
  const seen = new Set([JSON.stringify(first)]);
  const todo = [first];
  let ok = true;
  while (todo.length) {
    const s = todo.pop()!;
    let moved = false;
    const add = (c: S) => {
      moved = true;
      const k = JSON.stringify(c);
      if (!seen.has(k)) {
        seen.add(k);
        todo.push(c);
      }
    };
    s.t.forEach((t, i) => {
      if (!t.left) return;
      const [op, cond, bell] = lines(i)[t.pc].split(" ");
      const next = (f: (c: S, t: T) => void) => {
        const c = structuredClone(s);
        f(c, c.t[i]);
        add(c);
      };
      const on = (t: T) => {
        if (++t.pc === lines(i).length) {
          t.pc = 0;
          t.left--;
        }
      };
      if (t.mode === "asleep") {
        // Counted as a way out only when asked for, so that sleeping for good still shows.
        if (spurious) next((_, t) => (t.mode = "relock"));
        return;
      }
      if (t.mode === "between") return next((_, t) => (t.mode = "asleep"));
      if (t.mode === "relock" || op === "lock") {
        if (s.lock >= 0) return;
        return next((c, t) => {
          c.lock = i;
          if (t.mode === "run" || op === "if") on(t);
          t.mode = "run";
        });
      }
      if (["while", "if", "apart"].includes(op)) {
        const wait = cond === "full" ? s.n >= room : s.n <= 0;
        return next((c, t) => {
          if (!wait) return on(t);
          t.mode = op === "apart" ? "between" : "asleep";
          c.lock = -1;
        });
      }
      if (op === "put" || op === "take") {
        const d = op === "put" ? 1 : -1;
        if (s.n + d < 0 || s.n + d > room) ok = false;
        else next((c, t) => ((c.n += d), on(t)));
        return;
      }
      if (op === "unlock") return next((c, t) => ((c.lock = -1), on(t)));
      const heard = s.t.flatMap((o, j) => (o.left && o.mode === "asleep" && lines(j)[o.pc].split(" ")[2] === cond ? [j] : []));
      if (!heard.length) return next((_, t) => on(t));
      for (const who of op === "broadcast" ? [heard] : heard.map((j) => [j])) next((c, t) => (who.forEach((j) => (c.t[j].mode = "relock")), on(t)));
    });
    if (!moved && s.t.some((t) => t.left)) ok = false;
  }
  return { ok, states: seen.size };
}
