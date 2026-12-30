// Two hundred random task sets on a real kernel, one dot each. A dot's fill
// says in how many of its three runs a deadline was missed; the shaded part of
// a group in the upper half holds the sets that never_late had rejected.

/** [cleared by never_late, runs with a miss with the shorter period first, under EDF] */
export type SetRow = [number, number, number];
export type Data = Record<string, SetRow[]>;

const COLUMNS = 5;

function grid(sets: SetRow[], which: 1 | 2): string {
  const rank = (s: SetRow) => (which === 1 ? (1 - s[0]) * 10 : 0) + s[which];
  const dots = [...sets].sort((a, b) => rank(b) - rank(a));
  return dots.map((s) => `<span${which === 1 && !s[0] ? ' class="sd-no"' : ""}><i class="sd-${s[which]}"></i></span>`).join("");
}

export function render(data: Data): string {
  const loads = Object.keys(data).sort((a, b) => Number(a) - Number(b));
  const half = (title: string, which: 1 | 2) =>
    `<p class="sd-title">${title}</p><div class="sd-row">${loads
      .map((u) => {
        const load = `${Math.round(Number(u) * 100)}%`;
        const missed = data[u].filter((s) => s[which] > 0).length;
        return `<div role="img" aria-label="Load ${load}: ${missed} of ${data[u].length} sets missed a deadline${which === 1 ? `, ${data[u].filter((s) => !s[0]).length} were rejected by never_late` : ""}"><div class="sd-grid" style="--n:${COLUMNS}">${grid(data[u], which)}</div><small>${load}</small></div>`;
      })
      .join("")}</div>`;
  return `${half("Shorter period first", 1)}
${half("Nearer deadline first", 2)}
<p class="sd-legend"><span><i class="sd-0"></i> never late</span> <span><i class="sd-1"></i> late in 1 or 2 of 3 runs</span> <span><i class="sd-3"></i> late in all 3</span> <span><b class="sd-no"></b> rejected by <code>never_late</code></span></p>`;
}
