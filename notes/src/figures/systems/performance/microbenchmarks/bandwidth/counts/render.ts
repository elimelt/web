import { bar, KERNELS, KINDS, level, type Kind } from "./model.ts";

export interface State { count: Kind[]; cores: number }
export const OPENING: State = { count: ["r", "f", "w"], cores: 1 };
const MAX = 24;
const WORDS: Record<Kind, string> = { r: "read by the loop", f: "fetched before a write", w: "written" };

const pc = (gbs: number): string => `${Number(((100 * gbs) / MAX).toFixed(2))}%`;

export interface Row { widths: Record<Kind, string>; from: string; to: string; rate: string; all: string; level: boolean }
export interface View { rows: Row[]; bandFrom: string; bandTo: string; said: string }

export function view(s: State): View {
  const bars = KERNELS.map((k) => bar(k, s.count, s.cores));
  const same = level(bars.map((b) => b.rate));
  const rates = same.map((i) => bars[i].rate);
  return {
    rows: bars.map((b, i) => ({
      widths: { r: pc(b.parts.r), f: pc(b.parts.f), w: pc(b.parts.w) },
      from: pc(b.low),
      to: pc(b.high - b.low),
      rate: b.rate.toFixed(1),
      all: s.cores > 1 ? `${(b.rate * s.cores).toFixed(0)} in all` : "",
      level: same.includes(i),
    })),
    bandFrom: pc(rates.length ? Math.min(...rates) : 0),
    bandTo: pc(rates.length ? Math.max(...rates) - Math.min(...rates) : 0),
    said: same.length ? `${same.length} of 5 level` : "none level",
  };
}

export function render(s: State): string {
  const v = view(s);
  const boxes = KINDS.map(
    (k) => `<label><input type="checkbox" name="count-${k}"${s.count.includes(k) ? " checked" : ""} disabled><i class="bw-${k}"></i>${WORDS[k]}</label>`,
  ).join("");
  const cores = [1, 2, 3, 4]
    .map((n) => `<button type="button" name="cores" value="${n}" aria-pressed="${n === s.cores}" disabled>${n}</button>`)
    .join("");
  const rows = KERNELS.map((k, i) => {
    const r = v.rows[i];
    const tiles = k.lines.map(([kind, name]) => `<i class="bw-${kind}" data-kind="${kind}"${s.count.includes(kind) ? "" : ' data-off=""'}>${name}</i>`).join("");
    const parts = KINDS.map((kind) => `<b class="bw-${kind}" style="width:${r.widths[kind]}"></b>`).join("");
    return `<li data-row="${i}"${r.level ? ' class="bw-same"' : ""}><span class="bw-code"><code>${k.code}</code>${k.how ? `<em>${k.how}</em>` : ""}</span>
<span class="bw-tiles" aria-hidden="true">${tiles}</span>
<span class="bw-track"><span class="bw-bar">${parts}</span><span class="bw-spread" style="left:${r.from};width:${r.to}"></span></span>
<span class="bw-rate"><output>${r.rate}</output><small>${r.all}</small></span></li>`;
  }).join("\n");
  const ticks = [0, 5, 10, 15, 20].map((n) => `<span style="left:${pc(n)}">${n}</span>`).join("");
  return `<div class="bw-controls"><fieldset class="bw-count"><legend>Count the lines</legend>${boxes}</fieldset>
<div class="bw-cores" role="group" aria-label="Cores"><span>Cores</span>${cores}</div></div>
<div class="bw-plot"><div class="bw-head"><span>lines for 8 elements</span><strong data-part="said" aria-live="polite">${v.said}</strong></div>
<ul>${rows}</ul>
<div class="bw-grid" aria-hidden="true"><span class="bw-band" data-part="band" style="left:${v.bandFrom};width:${v.bandTo}"></span>${ticks}</div>
<p class="bw-unit">GB/s for each core</p></div>`;
}
