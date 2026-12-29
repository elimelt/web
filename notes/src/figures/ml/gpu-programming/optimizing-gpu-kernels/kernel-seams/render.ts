// Markup: the layer's operators with a seam between each two, and for writing
// one token and for reading a long prompt, what the joined seams saved.

import { READ, OPS, WRITE, apart, kernels, total, usual, type Joined, type Work } from "./model.ts";

const WORKS: { work: Work; label: string }[] = [
  { work: WRITE, label: "Writing one token" },
  { work: READ, label: "Reading 4,096 tokens" },
];

const us = (t: number): string => (t >= 1000 ? `${(t / 1000).toFixed(2)} ms` : t >= 10 ? `${Math.round(t)} µs` : `${t.toFixed(1)} µs`);

export function chainHtml(joined: Joined, live: boolean): string {
  return kernels(joined)
    .map(([a, b]) => {
      const inside = OPS.slice(a, b + 1)
        .map((o, i) => {
          const at = a + i;
          const seam = at < b ? seamHtml(at, true, live) : "";
          return `<span class="ks-op">${o.label}</span>${seam}`;
        })
        .join("");
      return `<span class="ks-link"><span class="ks-kernel">${inside}</span>${b < OPS.length - 1 ? seamHtml(b, false, live) : ""}</span>`;
    })
    .join("");
}

function seamHtml(i: number, on: boolean, live: boolean): string {
  const what = `${OPS[i].label} and ${OPS[i + 1].label}`;
  return `<button type="button" class="ks-seam${on ? " ks-on" : ""}" data-seam="${i}" aria-pressed="${on}" aria-label="${on ? "Split" : "Join"} ${what}" title="${on ? "Split" : "Join"}"${live ? "" : " disabled"}><span>${on ? "" : "+"}</span></button>`;
}

export function barsHtml(joined: Joined): string {
  return WORKS.map(({ work, label }) => {
    const [was, now] = [total(work, apart()), total(work, joined)];
    const all = was.run + was.launch;
    const saved = [was.run - now.run, was.launch - now.launch];
    const pct = (t: number) => `${((t / all) * 100).toFixed(2)}%`;
    const left = now.run + now.launch;
    const share = Math.round((1 - left / all) * 100);
    const parts = kernels(joined).length;
    const say = parts === OPS.length ? `${us(all)} in ${parts} kernels` : us(left) === us(all) ? `${us(all)}, as before` : `${us(left)} instead of ${us(all)}, ${share}% less`;
    const gains = [["run", saved[0], "running"], ["launch", saved[1], "launching"]] as const;
    const listed = gains.filter(([, t]) => t >= 0.05).map(([k, t, what]) => `<span class="ks-k ks-${k}"></span>${us(t)} ${what}`);
    const key = parts === OPS.length ? "Nothing joined, nothing saved" : `Saved: ${listed.join(", ")}`;
    return `<div class="ks-row"><p class="ks-say"><b>${label}</b><span>${say}</span></p>
<div class="ks-bar" role="img" aria-label="${share}% of the time saved"><i class="ks-left" style="width:${pct(left)}"></i><i class="ks-run" style="width:${pct(saved[0])}"></i><i class="ks-launch" style="width:${pct(saved[1])}"></i></div>
<p class="ks-saved">${key}</p></div>`;
  }).join("");
}

export function render(): string {
  const joined = usual();
  return `<div class="ks-chain" data-part="chain">${chainHtml(joined, false)}</div>
<div class="ks-tools"><button type="button" name="none" disabled>Split all</button><button type="button" name="usual" disabled>Join the usual six</button></div>
<div data-part="bars" aria-live="polite">${barsHtml(joined)}</div>
<p class="ks-key">Least times, at an H100’s peak rates</p>`;
}
