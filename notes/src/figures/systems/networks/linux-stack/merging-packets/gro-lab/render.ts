// Markup of the GRO lab. The row and the buffers share nine columns, so a
// buffer is drawn over the time it was held, under the packets it took.

import { bars, names, type Row, type Tile } from "./row.ts";

export const OPENING = "1 2 3 5 4 6 7 8 |";
export const CHOSEN = 5;
const COLUMN = 100 / 9;
/** The columns' share of the width, as in style.css; the reasons have the rest. */
const TIME = 72;

const pct = (columns: number) => `${(columns * COLUMN).toFixed(3)}%`;
const kind = (t: Tile) => `${t.other ? " gl-other" : ""}${t.half ? " gl-half" : ""}${t.push ? " gl-push" : ""}`;

export function rowHtml(row: Row, chosen: number, live: boolean): string {
  const name = names(row), off = live ? "" : " disabled";
  return row
    .map((t, i) => {
      const place = `place ${i + 1} of ${row.length}. Arrow keys move it.`;
      if (t === "end") return `<li><button type="button" class="gl-end" data-id="end" aria-label="End of the batch, ${place}"${off}><span>batch<br>ends</span></button></li>`;
      const about = [t.other && "other connection", t.half && "half size", t.push && "push flag"].filter(Boolean).join(", ");
      return `<li><button type="button" class="gl-tile${kind(t)}" data-id="${t.sent}" aria-pressed="${t.sent === chosen}" aria-label="Packet ${name.get(t.sent)}${about && `, ${about}`}, ${place}"${off}><i>${name.get(t.sent)}</i></button></li>`;
    })
    .join("");
}

export function barsHtml(row: Row, chosen: number): string {
  const name = names(row);
  const mark = row.indexOf("end");
  const at = (column: number) => `<div class="gl-poll" style="left:${((column / 9) * TIME).toFixed(2)}%"></div>`;
  // Packets after the mark are a second batch, which ends where the row does.
  const line = at(mark + 0.5) + (mark < row.length - 1 ? at(row.length) : "");
  return (
    line +
    bars(row)
      .map((b) => {
        const start = b.columns[0], last = b.columns[b.columns.length - 1];
        // A packet that ends its own buffer is in it; one that didn't fit, or the end of the poll, is not.
        const end = b.closed === last ? last + 1 : row[b.closed] === "end" ? b.closed + 0.5 : b.closed;
        const width = Math.min(end, 9) - start;
        const inside = b.columns
          .map((c) => {
            const t = row[c] as Tile;
            return `<i class="gl-body${kind(t)}${t.sent === chosen ? " gl-chosen" : ""}" style="left:${(((c - start) / width) * 100).toFixed(3)}%;width:${(100 / width).toFixed(3)}%"><span>${name.get(t.sent)}</span></i>`;
          })
          .join("");
        return `<div class="gl-line"><span class="gl-time"><span class="gl-buffer" style="left:${pct(start)};width:${pct(width)}">${inside}</span></span><span class="gl-why">${b.why}</span></div>`;
      })
      .join("")
  );
}

export const countHtml = (row: Row): string => {
  const n = bars(row).length;
  return `<b>${n}</b> buffer${n === 1 ? "" : "s"}`;
};

export function spoken(row: Row): string {
  const name = names(row), all = bars(row);
  return `${all.length} buffer${all.length === 1 ? "" : "s"}: ${all.map((b) => `${b.columns.map((c) => name.get((row[c] as Tile).sent)).join(" ")}, ${b.why}`).join("; ")}.`;
}

export const chosenHtml = (row: Row, chosen: number): string => `Make packet <b>${names(row).get(chosen)}</b>`;

const box = (name: string, label: string) => `<label><input type="checkbox" name="${name}" disabled> ${label}</label>`;

export function render(row: Row): string {
  return `<div class="gl-top"><ol class="gl-row" data-part="row">${rowHtml(row, CHOSEN, false)}</ol><span class="gl-count" data-part="count">${countHtml(row)}</span></div>
<div class="gl-bars" data-part="bars" aria-hidden="true">${barsHtml(row, CHOSEN)}</div>
<div class="gl-set"><span data-part="chosen">${chosenHtml(row, CHOSEN)}</span>${box("other", "another connection’s")}${box("half", "half size")}${box("push", "carry a push flag")}</div>
<p class="gl-say" data-part="say" aria-live="polite">${spoken(row)}</p>`;
}
