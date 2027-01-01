// Markup for the power failure figure. The same functions draw it at build time
// and in the browser.
import { cut, parse, place, tape, type Cut, type How, type Program, type Row, type Switch } from "./model.ts";
import { fileStrip, inWords } from "./draw.ts";

/** What the figure opens on: ten seconds after "saved", with nothing asked of the disk. */
export const OPENS = "rename-raw gap2";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const HOWS: [How, string][] = [
  ["truncate", "Empty the file, write it again"],
  ["overwrite", "Write over the old bytes"],
  ["rename", "Write a new file, rename it"],
];
const TOGGLE: Record<Switch, string> = {
  x: "another program calls fsync now",
  f: "call fsync on the file",
  d: "call fsync on the directory",
  raw: "",
};

export interface Mark { never: boolean; waiting: boolean; lost: boolean; landed: boolean; fate: string }
/** How row `i` looks once the power has failed after `k` rows. */
export function mark(i: number, k: number, c: Cut, gone: ReadonlySet<number>): Mark {
  const waiting = c.waiting.includes(i);
  const lost = waiting && gone.has(i);
  return { never: i >= k, waiting, lost, landed: i < k && !lost, fate: i >= k ? "" : !waiting ? "safe" : lost ? "lost" : "landed" };
}

export function rowsHtml(rows: Row[], p: Program, k = rows.length, c = cut(rows, k, new Set())): string {
  return rows
    .map((r, i) => {
      const m = mark(i, k, c, new Set());
      const cls = r.kind + (m.never ? " never" : "") + (m.waiting ? " waiting" : "");
      if (r.kind === "gap") return `<li class="${cls}" data-i="${i}"><span class="what">${r.text}</span></li>`;
      if (r.kind === "flush") return `<li class="${cls}" data-i="${i}"><span class="what">flush</span></li>`;
      if (r.kind === "write")
        return `<li class="${cls}" data-i="${i}"><label><input type="checkbox" name="w${i}" aria-label="${r.text}, reached the disk"${m.landed ? " checked" : ""} disabled><span class="what">${r.text}</span></label><span class="fate">${m.fate}</span></li>`;
      const code = r.toggle === "x" ? `<em>${r.text}</em>` : `<code>${esc(r.text)}</code>`;
      const line = r.toggle
        ? `<label><input type="checkbox" name="${r.toggle}" aria-label="${TOGGLE[r.toggle]}"${p[r.toggle] ? " checked" : ""} disabled><span class="what">${code}</span></label>`
        : `<span class="what">${code}</span>`;
      return `<li class="${cls}" data-i="${i}">${line}</li>`;
    })
    .join("");
}

const s = (n: number): string => (n < 1 ? "" : `${Math.round(n)}`);
export function when(c: Cut): string {
  if (!c.saved) return "before the program printed <q>saved</q>";
  if (c.to === null) return c.from! < 1 ? "any time after <q>saved</q>" : `${s(c.from!)} seconds or more after <q>saved</q>`;
  if (c.to < 1) return "just after <q>saved</q>";
  if (c.to - c.from! < 1) return `${s(c.from!)} seconds after <q>saved</q>`;
  return c.from! < 1 ? `within ${s(c.to)} seconds of <q>saved</q>` : `${s(c.from!)} to ${s(c.to)} seconds after <q>saved</q>`;
}

export function odds(c: Cut): string {
  const n = c.waiting.length;
  if (!n) return "Nothing is waiting for a flush, so this is the only outcome.";
  const w = n === 1 ? "One write is waiting" : `${n} writes are waiting`;
  if (c.same === c.ways) return `${w} for a flush. Whichever of them land, <code>config</code> reads the same.`;
  return `${w} for a flush. ${c.same === 1 ? "One" : c.same} of the ${c.ways} combinations ${c.same === 1 ? "gives" : "give"} this <code>config</code>.`;
}

export function foundHtml(c: Cut): string {
  const late = c.saved && !/^N\d+$/.test(c.found.config);
  return `<p class="when">Power failure ${when(c)}</p>
<dl><dt>config</dt><dd>${fileStrip(c.found.config)}<span class="says">${inWords(c.found.config)}</span></dd>${
    c.found.tmp ? `<dt>config.tmp</dt><dd>${fileStrip(c.found.tmp)}<span class="says">${inWords(c.found.tmp)}, left behind</span></dd>` : ""
  }</dl>
<p class="odds">${odds(c)}</p>${late ? '<p class="late">The program had already printed <q>saved</q>.</p>' : ""}`;
}

export function programHtml(p: Program): string {
  const radios = HOWS.map(
    ([how, says]) => `<label><input type="radio" name="how" value="${how}"${p.how === how ? " checked" : ""} disabled>${says}</label>`,
  ).join("");
  return `<fieldset class="how"><legend>How it saves</legend>${radios}</fieldset>
<label class="mount"><input type="checkbox" name="auto"${p.raw ? "" : " checked"} disabled><span>ext4 mounted with <code>auto_da_alloc</code>, its default</span></label>`;
}

export function render(): string {
  const { program, at } = parse(OPENS);
  const rows = tape(program);
  const k = place(rows, at);
  const c = cut(rows, k, new Set());
  return `<div class="program">${programHtml(program)}</div>
<div class="both">
<div class="tape" style="--k:${k};--n:${rows.length}"><ol data-part="rows">${rowsHtml(rows, program, k, c)}</ol>
<div class="cut" data-part="cut" role="slider" tabindex="0" aria-label="Where the power fails" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="${rows.length}" aria-valuenow="${k}"><span>power failure</span></div></div>
<div class="found" data-part="found" aria-live="polite">${foundHtml(c)}</div>
</div>`;
}
