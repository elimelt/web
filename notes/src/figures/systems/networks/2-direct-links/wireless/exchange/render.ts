// One row for each station, in the order they stand. A frame is a block in its
// sender's row, and its shade covers the rows that hear it.

import { FROM, READY, TO, costly, crash, play, tell, type Rules, type Scene, type Sent, type Who } from "./model.ts";

export const ROWS: Record<Scene, Who[]> = { hidden: ["A", "B", "C"], exposed: ["B", "A", "C", "D"] };
export const FIRST: Record<Scene, { rules: Rules; ready: number }> = {
  hidden: { rules: { scene: "hidden", ask: false, deaf: false }, ready: 120 },
  exposed: { rules: { scene: "exposed", ask: false, deaf: false }, ready: 100 },
};
/** The two rules a figure lets the reader choose from. */
export const CHOICE: Record<Scene, [string, Partial<Rules>][]> = {
  hidden: [
    ["listen, then send", { ask: false }],
    ["RTS and CTS first", { ask: true }],
  ],
  exposed: [
    ["listen, and wait", { deaf: false }],
    ["send anyway", { deaf: true }],
  ],
};

const pct = (us: number): string => `${Math.round(((us - FROM) / (TO - FROM)) * 1e4) / 100}%`;
const span = (a: number, b: number): string => {
  const [x, y] = [Math.max(FROM, a), Math.min(TO, b)];
  return `left:${pct(x)};width:${Math.round(((y - x) / (TO - FROM)) * 1e4) / 100}%`;
};

/** Where a mark stands: rows from the top, and how many it covers, of `n`. */
const box = (n: number, top: number, rows: number): string => `top:${Math.round((top / n) * 1e4) / 100}%;height:${Math.round((rows / n) * 1e4) / 100}%`;

export function plot(rules: Rules, ready: number): string {
  const rows = ROWS[rules.scene];
  const n = rows.length;
  const story = play(rules, ready);
  const shown = (crash(story) ? story.sent.slice(0, 2) : story.sent).filter((f) => f.start < TO && f.end > FROM);
  const row = (w: Who) => rows.indexOf(w);
  const owner = (f: Sent) => (f.by === "A" || f.to === "A" ? "a" : "c");
  const shades = shown
    .map((f) => {
      const top = Math.max(0, row(f.by) - 1);
      const bottom = Math.min(rows.length - 1, row(f.by) + 1);
      return `<i class="rx-shade rx-${owner(f)}" style="${span(f.start, f.end)};${box(n, top, bottom - top + 1)}"></i>`;
    })
    .join("");
  const blocks = shown.map((f) => {
      const long = f.kind === "frame" && f.start < TO - 60;
      const name = long || f.kind === "frame" ? "" : `<span class="rx-tag" style="left:${pct((f.start + Math.min(TO, f.end)) / 2)};${box(n, row(f.by), 0.3)}">${f.kind}</span>`;
      return `<b class="rx-block rx-${owner(f)}" style="${span(f.start, f.end)};${box(n, row(f.by) + 0.34, 0.46)}">${long ? "<span>frame</span>" : ""}</b>${name}`;
    }).join("");
  // What is lost in one overlap is one mark, at the receiver.
  const hurts = new Map<string, Sent[]>();
  for (const f of shown.filter((g) => g.hurt && g.hurt[0] < TO)) {
    const key = `${f.to}${Math.max(f.hurt![0], FROM)}`;
    hurts.set(key, [...(hurts.get(key) ?? []), f]);
  }
  // A try lost inside a longer loss needs no mark of its own.
  const inside = (f: Sent) => shown.some((g) => g.hurt && g.to === f.to && g.hurt[0] <= f.hurt![0] && g.hurt[1] >= f.hurt![1] && g.hurt[1] - g.hurt[0] > f.hurt![1] - f.hurt![0]);
  const marks = [...hurts.values()]
    .filter((all) => !all.every(inside))
    .map((all) => {
      const f = all.find((g) => g.kind === "frame") ?? all[0];
      const word = all.length > 1 && all.every((g) => g.kind === f.kind) ? "both lost" : `${f.kind} lost`;
      const [from, to] = f.hurt!;
      const wide = to - from > 90;
      // A receiver that is sending itself keeps its bar and its label: the loss goes below, the word to a free side.
      const own = shown.find((g) => g.by === f.to && g.start < to && g.end > from);
      if (own) {
        const left = from - FROM > 100;
        return `<b class="rx-lost" style="${span(from, to)};${box(n, row(f.to) + 0.8, 0.2)}"></b><span class="rx-beside${left ? " rx-before" : ""}" style="left:${pct(left ? from : own.end)};${box(n, row(f.to) + 0.68, 0.32)}">${word}</span>`;
      }
      const beside = wide ? "" : `<span class="rx-beside" style="left:${pct(to)};${box(n, row(f.to) + 0.4, 0.3)}">${word}</span>`;
      return `<b class="rx-lost" style="${span(from, to)};${box(n, row(f.to) + 0.25, 0.64)}">${wide ? `<span>${word}</span>` : ""}</b>${beside}`;
    })
    .join("");
  const waits = crash(story) ? "" : story.waits.filter((w) => w.from < TO).map((w) => `<b class="rx-wait" style="${span(w.from, w.to)};${box(n, row(w.who) + 0.34, 0.46)}"><span>waits</span></b>`).join("");
  const mark = `<i class="rx-ready" style="left:${pct(ready)};${box(n, row("C") + 0.3, n - row("C") - 0.3)}"></i>`;
  return `${shades}${rows.map((w, i) => `<span class="rx-name" style="${box(n, i, 1)}">${w}</span>`).join("")}${waits}${blocks}${marks}${mark}`;
}

/** Under the axis: where C's frame may be ready and a frame is lost. */
export const strip = (rules: Rules): string => costly(rules).map(([a, b]) => `<i style="${span(a, b)}"></i>`).join("");

export const readyText = (us: number): string => `${us < 0 ? "−" : ""}${Math.abs(us)} µs`;

export function render(scene: Scene): string {
  const { rules, ready } = FIRST[scene];
  const said = tell(rules, ready);
  const pressed = CHOICE[scene].findIndex(([, r]) => Object.entries(r).every(([k, v]) => rules[k as "ask"] === v));
  return `<div class="rx-rules" role="group" aria-label="What a sender does">${CHOICE[scene].map(([name], i) => `<button type="button" name="rule" value="${i}" aria-pressed="${i === pressed}" disabled>${name}</button>`).join("")}</div>
<div class="rx-plot" data-part="plot" style="height:${ROWS[scene].length * 2.9}rem" role="img" aria-label="${said.text}">${plot(rules, ready)}</div>
<div class="rx-axis" aria-hidden="true">${[0, 100, 200, 300, 400].map((t) => `<span style="left:${pct(t)}">${t}</span>`).join("")}<span class="rx-unit">µs</span></div>
<div class="rx-cost" data-part="cost" aria-hidden="true">${strip(rules)}</div>
<label class="rx-when"><input type="range" name="ready" min="${READY.min}" max="${READY.max}" step="4" value="${ready}" aria-valuetext="${readyText(ready)}" disabled><span>C’s frame is ready at <output name="at">${readyText(ready)}</output>, A’s at 0. <span class="rx-key">Red: moments that cost a whole frame.</span></span></label>
<p class="rx-say${said.good ? "" : " rx-bad"}" data-part="say" aria-live="polite">${said.text}</p>`;
}
