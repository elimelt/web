// Markup for the end-to-end check path. The build renders the path with the
// MIT arrangement in place and the simulation's results for it; the client
// redraws the controls' states and the results as the reader rearranges
// faults and checks.

import { esc } from "../../shared/format";
import {
  ATTEMPT_CAP,
  LOSS_RATES,
  PACKETS,
  cloneConfig,
  expectedAttempts,
  presetMit,
  simulate,
  type Config,
  type Link,
  type Stats,
} from "./model";

const NAMES = { diskA: "Disk A", hostA: "Host A", link1: "Link 1", gw: "Gateway", link2: "Link 2", hostB: "Host B", diskB: "Disk B" } as const;
const FAULT_WORD = { diskA: "read error", hostA: "memory error", gw: "byte-swap", hostB: "memory error", diskB: "write error" } as const;

/** Thousands separators that do not depend on the reader's locale. */
export const group = (n: number): string => {
  const [i, f] = String(n).split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? `.${f}` : "");
};

/** A positive number for the readout: grouped digits, or a power of ten when huge. */
export function big(x: number): string {
  if (!Number.isFinite(x)) return "∞";
  if (x >= 1e6) {
    const e = Math.floor(Math.log10(x));
    const sup = String(e).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]);
    return `${(x / 10 ** e).toFixed(1)} × 10${sup}`;
  }
  if (x >= 100) return group(Math.round(x));
  return x.toFixed(x >= 10 ? 1 : 2);
}

const pct = (k: number, n: number) => (n ? `${((100 * k) / n).toFixed(k && (100 * k) / n < 1 ? 1 : 0)}%` : "–");

const chip = (name: string, site: string, on: boolean, text: string, kind: "fault" | "check", label: string) =>
  `<button type="button" class="e2e-check-path-chip e2e-check-path-${kind}" name="${name}" data-site="${site}" aria-pressed="${on}" aria-label="${esc(label)}" disabled>${text}</button>`;

function lossSelect(link: Link, loss: number): string {
  const opts = LOSS_RATES.map((p) => `<option value="${p}"${p === loss ? " selected" : ""}>${p === 0 ? "no loss" : `loss ${p * 100}%`}</option>`).join("");
  return `<select name="loss" data-site="${link}" aria-label="${NAMES[link]} packet loss rate" disabled>${opts}</select>`;
}

export const sendsText = (st: Stats, link: Link): string => {
  const done = st.attempts - st.current;
  if (!st.transfers || !st.attempts) return "&nbsp;";
  const perFile = (st.sends[link] / st.attempts) * (done / st.transfers);
  return `${big(perFile)} sends per file`;
};

function card(c: Config, site: keyof typeof NAMES, st: Stats): string {
  let body: string;
  if (site === "link1" || site === "link2") {
    const l = c.link[site];
    body = [
      lossSelect(site, l.loss),
      chip("noise", site, l.noise, "noise", "fault", `${NAMES[site]}: noise damages transmissions`),
      chip("hop", site, l.hop, "hop checksum", "check", `${NAMES[site]}: hop checksum`),
      chip("arq", site, l.arq, "retransmit", "check", `${NAMES[site]}: link retransmission`),
      `<span class="e2e-check-path-sends" data-part="sends-${site}">${sendsText(st, site)}</span>`,
    ].join("");
  } else {
    body = chip("fault", site, c.fault[site], FAULT_WORD[site], "fault", `${NAMES[site]}: ${FAULT_WORD[site]} damages packets`);
  }
  const kind = site.startsWith("link") ? "link" : site === "gw" ? "gw" : "node";
  return `<li class="e2e-check-path-card e2e-check-path-${kind}" data-site="${site}"><span class="e2e-check-path-name">${NAMES[site]}</span><span class="e2e-check-path-chips">${body}</span></li>`;
}

export function results(c: Config, st: Stats): string {
  const n = st.transfers;
  const rows: string[] = [];
  const row = (k: string, v: string, tone = "") => rows.push(`<tr${tone ? ` data-tone="${tone}"` : ""}><th scope="row">${k}</th><td>${v}</td></tr>`);
  row("Files transferred", `${group(n)}${st.done ? "" : " so far"}`);
  row("Delivered damaged, undetected", `${group(st.corrupt)} (${pct(st.corrupt, n)})`, st.corrupt ? "bad" : "");
  if (!c.e2e) row("Left incomplete, packets missing", `${group(st.incomplete)} (${pct(st.incomplete, n)})`, st.incomplete ? "warn" : "");
  if (c.e2e) {
    const done = st.attempts - st.current;
    const mean = n ? done / n : 0;
    row("Whole-file attempts per file", `${n ? big(mean) : "–"} <span class="e2e-check-path-formula">expected ${big(expectedAttempts(c))}</span>`);
    if (st.gaveUp) row(`Abandoned after ${group(ATTEMPT_CAP)} attempts`, `${group(st.gaveUp)} (${pct(st.gaveUp, n)})`, "warn");
  }
  return `<table class="e2e-check-path-table"><tbody>${rows.join("")}</tbody></table>`;
}

export function controls(c: Config, st: Stats): string {
  const sites = ["diskA", "hostA", "link1", "gw", "link2", "hostB", "diskB"] as const;
  return `<ol class="e2e-check-path-path" data-part="path">${sites.map((s) => card(c, s, st)).join("")}</ol>
<div class="e2e-check-path-e2e"><span class="e2e-check-path-bracket" aria-hidden="true"></span>${chip(
    "e2e",
    "e2e",
    c.e2e,
    "end-to-end check",
    "check",
    "End-to-end check: B reads the file back, checksums it and compares with A; a mismatch or a missing packet resends the whole file",
  )}<span class="e2e-check-path-e2etext">B reads the file back from disk, checksums it and compares with A's checksum of the original; any mismatch or missing packet resends the whole file.</span></div>`;
}

export function render(): string {
  const c = cloneConfig(presetMit());
  const st = simulate(c);
  return `<figure class="e2e-check-path">
<div data-part="controls">${controls(c, st)}</div>
<div class="e2e-check-path-out">
<div data-part="results" aria-live="polite">${results(c, st)}</div>
<p class="e2e-check-path-presets"><button type="button" name="preset" value="mit" disabled>MIT gateway</button> <button type="button" name="preset" value="lossy" disabled>Lossy link</button> <button type="button" name="preset" value="clear" disabled>Clear</button></p>
</div>
<figcaption>A simulation: each file of ${group(PACKETS)} packets is sent across the path as arranged; up to 400 files (fewer when retries run long) from a fixed seed. Red marks faults, green checks. Disk, memory and gateway faults and link noise each damage one packet in 1,000 where they are placed (a swapped byte pair per million bytes copied, for 1,000-byte packets). A hop checksum covers only its own link, and a packet it rejects counts as lost there. “Expected” is 1/<i>P</i>, where <i>P</i> is the exact probability that one attempt delivers every packet intact.</figcaption>
</figure>`;
}
