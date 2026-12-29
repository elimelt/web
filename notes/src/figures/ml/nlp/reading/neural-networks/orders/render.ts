// Six orders of the same three letters, and what Shakespeare writes after each.

export type Orders = Record<string, { seen: number; next: Array<[string, number]> }>;

export interface Row {
  order: string;
  seen: number;
  /** The commonest next characters with their share, then "" for all the others. */
  next: Array<[string, number]>;
}

const NAMES: Record<string, string> = { " ": "space", "\n": "line end" };
const FEWEST = 0.06;

export function rows(data: Orders): Row[] {
  const made = Object.entries(data).map(([order, { seen, next }]) => {
    const kept = next.map(([c, n]) => [c, n / seen] as [string, number]).filter(([, s]) => s >= FEWEST);
    return { order, seen, next: [...kept, ["", 1 - kept.reduce((s, [, p]) => s + p, 0)] as [string, number]] };
  });
  return made.sort((a, b) => b.next[0][1] - a.next[0][1]);
}

export const largest = (r: Row): [string, number] => r.next[0];

export function render(data: Orders): string {
  return (
    rows(data)
      .map(({ order, next }) => {
        const bits = next
          .filter(([, p]) => p > 0.001)
          .map(([c, p], i) => {
            const name = NAMES[c] ?? c;
            const wide = p * 100 > name.length * 1.6 + 2.5;
            return `<i class="${c ? `no-${Math.min(i, 3)}` : "no-rest"}" style="width:${(p * 100).toFixed(1)}%">${c && wide ? name : ""}</i>`;
          })
          .join("");
        const said = next.filter(([c]) => c).map(([c, p]) => `${NAMES[c] ?? c} ${Math.round(p * 100)}%`).join(", ");
        return `<div class="no-row"><b>${order}</b><span class="no-bar" role="img" aria-label="${said}">${bits}</span></div>`;
      })
      .join("\n") + `\n<p class="no-key">The next character, by how often it follows. Blank: all the others.</p>`
  );
}
