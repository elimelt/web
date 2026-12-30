// Markup for a run: one row per client with a bar for each operation, a knob
// at the instant it is given, and the shared value those instants produce.

import { SPAN, clients, opening, range, story, type Board, type Op, type Rule, type RunName } from "./model.ts";

const ROW = 52;
const BAR = 19;
const KNOB = 38;
/** A read shorter than this can't be moved inside its own bar. */
const SLIVER = 1;
const COLOUR = { café: "ex-cafe", park: "ex-park", pier: "ex-pier" } as const;
/** Present in every board; the tests look for it. */
export const ONE_LINE = "ex-strip";

const pct = (t: number): string => `${((t / SPAN) * 100).toFixed(2)}%`;

const rows = (b: Board): string[] => clients(b.ops).sort((x, y) => Number(y === b.whose) - Number(x === b.whose));
const height = (b: Board): number => rows(b).length * ROW + 4;

const movable = (o: Op, rule: Rule): boolean => rule !== "clock" || o.end - o.start > SLIVER;

export interface Look {
  knob: string;
  stem: string;
  tie: string;
}

/** Positions of the parts that follow an instant; also used while dragging. */
export function look(b: Board, o: Op): Look {
  const t = b.at[o.id];
  const top = rows(b).indexOf(o.who) * ROW;
  const inside = t >= o.start - 0.01 && t <= o.end + 0.01;
  const from = inside ? top + BAR + 8 : top + KNOB;
  const near = t < o.start ? o.start : o.end;
  return {
    knob: `left:${pct(t)};top:${top + KNOB}px`,
    stem: `left:${pct(t)};top:${from}px;height:${height(b) - from}px`,
    tie: inside ? "display:none" : `left:${pct(Math.min(t, near))};width:${pct(Math.abs(near - t))};top:${top + BAR + 9}px;height:${KNOB - BAR - 9}px`,
  };
}

const say = (o: Op): string => `${o.kind === "set" ? "write" : "read"} ${o.place}`;

export const label = (b: Board, o: Op): string => `${o.who} ${say(o)}, at ${b.at[o.id].toFixed(0)} ms`;

export function stripHtml(b: Board): string {
  const s = story(b);
  const spells = s.spells
    .filter((x) => x.to > x.from)
    .map((x) => `<i class="${COLOUR[x.place]}" style="left:${pct(x.from)};width:${pct(x.to - x.from)}">${(x.to - x.from) / SPAN > 0.115 ? x.place : ""}</i>`)
    .join("");
  const marks = s.wrong.map((o) => `<b class="ex-miss" style="left:${pct(b.at[o.id])}">×</b>`).join("");
  return spells + marks;
}

export function boardHtml(b: Board, i: number, rule: Rule, live: boolean): string {
  const names = rows(b);
  const wrong = new Set(story(b).wrong.map((o) => o.id));
  const parts = b.ops.map((o) => {
    const at = look(b, o);
    const top = names.indexOf(o.who) * ROW;
    const thin = o.end - o.start <= SLIVER;
    const cls = `${COLOUR[o.place]} ex-${o.kind}`;
    const text = thin ? `right:${pct(SPAN - o.end)}` : `left:${pct(o.start)}`;
    const can = movable(o, rule);
    const [lo, hi] = range(b, o, rule);
    const slider = live && can ? `tabindex="0" role="slider" aria-valuemin="${lo.toFixed(0)}" aria-valuemax="${hi.toFixed(0)}" aria-valuenow="${b.at[o.id].toFixed(0)}" aria-label="${label(b, o)}"` : `aria-hidden="true"`;
    return `<span class="ex-text" style="${text};top:${top}px">${say(o)}</span>
<span class="ex-bar ${cls}${thin ? " ex-thin" : ""}" style="left:${pct(o.start)};width:${pct(o.end - o.start)};top:${top + BAR}px"${can ? ` data-op="${o.id}"` : ""}></span>
<span class="ex-tie" data-tie="${o.id}" data-side="${b.at[o.id] < o.start ? "left" : "right"}" style="${at.tie}"></span>
<span class="ex-stem${wrong.has(o.id) ? " ex-wrong" : ""}" data-stem="${o.id}" style="${at.stem}"></span>
<span class="ex-knob ${cls}${wrong.has(o.id) ? " ex-wrong" : ""}${can ? "" : " ex-fixed"}" data-knob="${o.id}"${can ? ` data-op="${o.id}"` : ""} style="${at.knob}" ${slider}></span>`;
  });
  const h = height(b);
  const ticks = [0, 10, 20, 30, 40, 50].map((t) => `<span style="left:${pct(t)}">${t}${t === 50 ? "<i> ms</i>" : ""}</span>`).join("");
  return `${b.whose ? `<p class="ex-whose">${b.whose}’s order</p>` : ""}<div class="ex-board" data-board="${i}">
<div class="ex-names" style="height:${h + 30}px">${names.map((n, r) => `<span style="top:${r * ROW + BAR - 7}px">${n}</span>`).join("")}<span style="top:${h + 6}px">place</span></div>
<div class="ex-plot" data-part="plot" style="height:${h + 48}px">${parts.join("\n")}
<div class="ex-strip" data-part="strip" style="top:${h}px">${stripHtml(b)}</div>
<div class="ex-ticks" style="top:${h + 32}px" aria-hidden="true">${ticks}</div></div>
</div>`;
}

export function sayHtml(bs: Board[]): string {
  const wrong = bs.flatMap((b) => {
    const s = story(b);
    return s.wrong.map((o) => `${b.whose && bs.length > 1 ? `In ${b.whose}’s order, ` : ""}${o.who} read ${o.place}, but the value at that instant was ${s.was[o.id]}.`);
  });
  if (wrong.length) return `<b class="ex-no">×</b> ${wrong.slice(0, 2).join(" ")}`;
  const ends = bs.length > 1 ? ` ${bs.map((b) => `${b.whose}’s order ends with ${story(b).spells.at(-1)!.place}`).join(", ")}.` : "";
  return `<b class="ex-yes">Every read is correct.</b>${ends}`;
}

const WORDS: Record<RunName, { legend: string; rules: Partial<Record<Rule, string>> }> = {
  checked: { legend: "", rules: {} },
  local: { legend: "Each instant is", rules: { clock: "within its bar", own: "anywhere, in its client’s order" } },
  anywhere: { legend: "Operations are in", rules: { own: "one order for all", each: "one order per client" } },
};

export function render(name: RunName, rules: Rule[], caption = ""): string {
  const bs = opening(name, rules[0]);
  const w = WORDS[name];
  const choice =
    rules.length > 1
      ? `<fieldset class="ex-rules"><legend>${w.legend}</legend>${rules
          .map((r, i) => `<label><input type="radio" name="rule-${name}" value="${r}"${i ? "" : " checked"} disabled><span>${w.rules[r]}</span></label>`)
          .join("")}</fieldset>`
      : "";
  return `${choice}<div data-part="boards">${bs.map((b, i) => boardHtml(b, i, rules[0], false)).join("")}</div>
<p class="ex-say" data-part="say" aria-live="polite">${sayHtml(bs)}</p>${caption ? `<p class="ex-cap">${caption}</p>` : ""}`;
}
