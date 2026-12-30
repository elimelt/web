// Markup shared by the note's time lines: one lane per task, time from left
// to right. Positions are percentages, so type keeps its size on a phone.
// Orange with stripes is work that could have waited; grey is the rest.

export interface Piece {
  start: number;
  end: number;
  /** "plain", "wait" (could have waited), "late" (after its deadline) or "lock" (while holding the lock). */
  look?: string;
  label?: string;
}

export interface Lane {
  name: string;
  detail?: string;
  pieces: Piece[];
  /** Releases of the task, each also the deadline of the job before. */
  marks?: number[];
  extra?: string;
}

const pc = (x: number, span: number): string => `${((x / span) * 100).toFixed(3)}%`;

export function lanesHtml(lanes: Lane[], span: number, over = ""): string {
  return lanes
    .map(({ name, detail, pieces, marks = [], extra = "" }) => {
      const p = pieces
        .map((b) => `<i class="rt-${b.look ?? "plain"}" style="left:${pc(b.start, span)};width:${pc(b.end - b.start, span)}">${b.label ? `<span>${b.label}</span>` : ""}</i>`)
        .join("");
      const m = marks.map((at) => `<b class="rt-mark" style="left:${pc(at, span)}"></b>`).join("");
      return `<div class="rt-lane"><div class="rt-name">${name}${detail ? `<small>${detail}</small>` : ""}</div><div class="rt-track">${p}${m}${extra}</div></div>`;
    })
    .join("") + (over ? `<div class="rt-lane rt-over"><div class="rt-name"></div><div class="rt-track">${over}</div></div>` : "");
}

export function axisHtml(ticks: number[], span: number, text: (t: number) => string = String): string {
  return `<div class="rt-lane rt-axis"><div class="rt-name"></div><div class="rt-track">${ticks.map((t) => `<span${t === span ? ' class="rt-edge"' : ""} style="left:${pc(t, span)}">${text(t)}</span>`).join("")}</div></div>`;
}

export const at = pc;
