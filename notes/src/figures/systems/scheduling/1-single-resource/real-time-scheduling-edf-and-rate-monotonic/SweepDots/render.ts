// Two hundred random task sets on a real kernel, one dot each. A dot's fill
// says in how many of its three runs a deadline was missed; the line under
// a group of the upper row encloses the sets the analysis had rejected.

/** [accepted by the analysis, runs with a miss under fixed priorities, under EDF] */
export type SetRow = [number, number, number];
export type Data = Record<string, SetRow[]>;

const COLUMNS = 5;

function grid(sets: SetRow[], which: 1 | 2): string {
  const key = (s: SetRow) => (which === 1 ? (1 - s[0]) * 10 : 0) + s[which];
  const dots = [...sets].sort((a, b) => key(b) - key(a));
  return dots.map((s) => `<i class="sd-${s[which]}${which === 1 && !s[0] ? " sd-no" : ""}"></i>`).join("");
}

export function render(data: Data): string {
  const loads = Object.keys(data).sort((a, b) => Number(a) - Number(b));
  const row = (title: string, which: 1 | 2) =>
    `<p class="sd-title">${title}</p><div class="sd-row">${loads
      .map((u) => {
        const missed = data[u].filter((s) => s[which] > 0).length;
        return `<div class="sd-cell" role="img" aria-label="Load ${Math.round(Number(u) * 100)}%: ${missed} of ${data[u].length} sets missed a deadline${which === 1 ? `, ${data[u].filter((s) => !s[0]).length} were rejected by the analysis` : ""}"><div class="sd-grid" style="--n:${COLUMNS}">${grid(data[u], which)}</div></div>`;
      })
      .join("")}</div>`;
  return `${row("Shorter period first", 1)}
${row("Nearer deadline first", 2)}
<div class="sd-row sd-axis" aria-hidden="true">${loads.map((u) => `<span>${Math.round(Number(u) * 100)}%</span>`).join("")}</div>
<p class="sd-key"><span><i class="sd-0"></i> never late</span> <span><i class="sd-1"></i> late in 1 or 2 of 3 runs</span> <span><i class="sd-3"></i> late in all 3</span> <span><i class="sd-3 sd-no"></i> ringed: the analysis says it can be late</span></p>`;
}
