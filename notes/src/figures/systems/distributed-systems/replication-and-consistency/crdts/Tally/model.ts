// Two phones count birds and send each other copies of their count. Each copy
// can arrive late, or again. Three ways of merging run on the same messages.
export const PHONES = ["Ana", "Ben"] as const;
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

const zero = (): Count => ({ sum: 0, max: 0, per: { Ana: 0, Ben: 0 } });
export const total = (c: PerPhone) => c.Ana + c.Ben;
export const other = (p: Phone): Phone => (p === "Ana" ? "Ben" : "Ana");

export function merge(mine: Count, theirs: Count): Count {
  return {
    sum: mine.sum + theirs.sum,
    max: Math.max(mine.max, theirs.max),
    per: { Ana: Math.max(mine.per.Ana, theirs.per.Ana), Ben: Math.max(mine.per.Ben, theirs.per.Ben) },
  };
}

export function play(steps: Step[]): World {
  const w: World = { phone: { Ana: zero(), Ben: zero() }, sent: [], birds: { Ana: 0, Ben: 0 } };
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
export const START: Step[] = [...saw("Ana", 3), { send: "Ana" }, { deliver: 0 }, ...saw("Ana", 2), ...saw("Ben", 1), { send: "Ana" }, { send: "Ben" }, { deliver: 1 }, { deliver: 2 }];
export const MOST = 9;
