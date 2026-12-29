// Two phones count birds and send each other copies of their count. Each copy
// can arrive late, or again. Three ways of merging run on the same messages.
export const PHONES = ["Iris", "Omar"] as const;
export type Phone = (typeof PHONES)[number];
export type PerPhone = Record<Phone, number>;
export interface Count {
  sum: number;
  max: number;
  per: PerPhone;
}
export type Step = { saw: Phone } | { send: Phone } | { deliver: number };
export interface World {
  phone: Record<Phone, Count>;
  /** Every copy ever sent, as it was when it left. */
  sent: Array<{ from: Phone; copy: Count; arrived: number }>;
  birds: PerPhone;
}

const zero = (): Count => ({ sum: 0, max: 0, per: { Iris: 0, Omar: 0 } });
export const total = (c: PerPhone) => c.Iris + c.Omar;
export const other = (p: Phone): Phone => (p === "Iris" ? "Omar" : "Iris");

export function merge(mine: Count, theirs: Count): Count {
  return {
    sum: mine.sum + theirs.sum,
    max: Math.max(mine.max, theirs.max),
    per: { Iris: Math.max(mine.per.Iris, theirs.per.Iris), Omar: Math.max(mine.per.Omar, theirs.per.Omar) },
  };
}

export function play(steps: Step[]): World {
  const w: World = { phone: { Iris: zero(), Omar: zero() }, sent: [], birds: { Iris: 0, Omar: 0 } };
  for (const s of steps) {
    if ("saw" in s) {
      const c = w.phone[s.saw];
      w.birds[s.saw]++;
      w.phone[s.saw] = { sum: c.sum + 1, max: c.max + 1, per: { ...c.per, [s.saw]: c.per[s.saw] + 1 } };
    } else if ("send" in s) w.sent.push({ from: s.send, copy: w.phone[s.send], arrived: 0 });
    else {
      const m = w.sent[s.deliver];
      const to = other(m.from);
      m.arrived++;
      w.phone[to] = merge(w.phone[to], m.copy);
    }
  }
  return w;
}

const saw = (saw: Phone, n: number): Step[] => Array.from({ length: n }, () => ({ saw }));
export const START: Step[] = [...saw("Iris", 3), { send: "Iris" }, { deliver: 0 }, ...saw("Iris", 2), ...saw("Omar", 1), { send: "Iris" }, { send: "Omar" }, { deliver: 1 }, { deliver: 2 }];
export const MOST = 9;
