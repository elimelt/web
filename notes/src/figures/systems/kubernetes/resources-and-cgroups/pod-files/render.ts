// Markup of the translator: the pod's text with its quantities marked, and the
// files a node writes for it, with what one quantity would leave behind.

import { esc } from "#lib/format.ts";
import { effect, leafId, NODE, PODS, read, type Effect, type FileName, type Group, type Leaf, type Pod, type Written, START, write } from "./model.ts";

const cpus = (m: number): string => `${Number((m / 1000).toFixed(3))} CPU${m === 1000 ? "" : "s"}`;
const cores = (m: number): string => (m % 1000 ? `${m}m` : String(m / 1000));
export const size = (b: number): string => {
  for (const [unit, by] of [["GiB", 2 ** 30], ["MiB", 2 ** 20], ["KiB", 2 ** 10]] as const) if (b >= by) return `${Number((b / by).toFixed(2))} ${unit}`;
  return `${b} byte${b === 1 ? "" : "s"}`;
};
const WORD = { cpu: "CPU", memory: "memory" };
export const nameOf = (l: Leaf): string => `${l.of < 0 ? "the pod" : l.owner}’s ${WORD[l.what]} ${l.kind === "requests" ? "request" : "limit"}`;

/** The text once more, under the textarea, with every quantity marked. */
export function markedHtml(text: string, leaves: Leaf[], on: Leaf | null): string {
  let at = 0;
  let out = "";
  for (const l of leaves) {
    out += `${esc(text.slice(at, l.start))}<mark class="pf-${l.kind}${l === on ? " pf-on" : ""}">${esc(text.slice(l.start, l.end))}</mark>`;
    at = l.end;
  }
  return `${out}${esc(text.slice(at))}\n`;
}

const says = (f: FileName, g: Group): string => {
  if (f === "cpu.weight") return g.from.cpu ? `${cores(g.from.cpu)} requested` : "the least there is";
  if (f === "cpu.max") return g.from.cpuLimit ? `at most ${cpus(g.from.cpuLimit)}` : "no cap";
  if (f === "memory.max") return g.from.memoryLimit ? `at most ${size(g.from.memoryLimit)}` : "no cap";
  if (f === "memory.min") return "protects nothing";
  return g.from.memory ? `${size(g.from.memory)} requested` : "";
};

function groupHtml(g: Group, h: Group | undefined): string {
  const rows = (Object.keys(g.files) as FileName[]).map((f) => {
    const [now, then] = [g.files[f], h?.files[f] ?? g.files[f]];
    const kind = f === "cpu.max" || f === "memory.max" ? "limits" : f === "memory.min" ? "none" : "requests";
    const value = now === then ? `<code><span>${now}</span></code> <small>${says(f, g)}</small>` : `<code><s>${now}</s> <span>${then}</span></code> <small>${says(f, h!)}</small>`;
    return `<tr class="pf-${kind}${now === then ? "" : " pf-changed"}"><th scope="row">${f}</th><td>${value}</td></tr>`;
  });
  return `<table><caption>${g.name === "pod" ? "The pod’s cgroup" : `<b>${esc(g.name)}</b>, inside it`}</caption><tbody>${rows.join("")}</tbody></table>`;
}

const reserved = (w: Written): string => `${cores(w.reserved.cpu)} CPU, ${size(w.reserved.memory)}`;
const PLACE = { Guaranteed: "kubepods.slice", Burstable: "kubepods-burstable.slice", BestEffort: "kubepods-besteffort.slice" };

export function filesHtml(now: Written, then: Written | null): string {
  const swap = (a: string, b: string | undefined): string => (b === undefined || a === b ? a : `<s>${a}</s> <span class="pf-new">${b}</span>`);
  return `<p class="pf-node"><span>Scheduler sets aside</span> ${swap(reserved(now), then ? reserved(then) : undefined)}</p>
<p class="pf-node"><span>${swap(now.qos, then?.qos)}, so under</span> ${swap(PLACE[now.qos], then ? PLACE[then.qos] : undefined)}</p>
${groupHtml(now.pod, then?.pod)}<div class="pf-inside">${now.containers.map((c, i) => groupHtml(c, then?.containers[i])).join("")}</div>`;
}

export function wordsHtml(pod: Pod, now: Written, leaf: Leaf | null, e: Effect | null, deleted = false): string {
  const over = now.reserved.cpu > NODE.cpu || now.reserved.memory > NODE.memory;
  if (over) return `This pod asks for more than the node has (4 CPUs, 16 GiB). The scheduler would leave it Pending, and nothing would be written.`;
  if (!leaf || !e) return "Put the cursor on a quantity to see what goes with it.";
  const head = `<b>${deleted ? "Deleted" : "Without"} ${esc(nameOf(leaf))}:</b>`;
  if (!e.after) return `${head} refused. ${esc(e.why!)}.`;
  const r = leaf.of < 0 ? pod.resources! : pod.containers[leaf.of].resources;
  const filled = leaf.kind === "requests" && r.limits[leaf.what] !== undefined ? ` The API server puts the limit, ${esc(leaf.what === "cpu" ? cores(r.limits.cpu!) : size(r.limits.memory!))}, in its place.` : "";
  const n = e.cgroup.length;
  const files = n ? `${n} cgroup ${n === 1 ? "file" : "files"} ${deleted ? "changed" : n === 1 ? "changes" : "change"}${e.scores.length ? ", and the OOM scores" : ""}.` : `no cgroup file ${deleted ? "changed" : "changes"}${e.scores.length ? ", only the OOM score of the processes" : ""}.`;
  const moved = e.after.qos !== write(pod).qos ? ` The pod ${deleted ? "became" : "becomes"} ${e.after.qos}, so its cgroup ${deleted ? "moved" : "moves"}.` : "";
  return `${head} ${files}${moved}${filled}`;
}

export function deleteText(leaf: Leaf | null): string {
  return leaf ? `Delete ${nameOf(leaf)}` : "Delete";
}

export function render(): string {
  const text = START.pod;
  const { pod, leaves } = read(text);
  const leaf = leaves.find((l) => leafId(l) === START.select)!;
  const now = write(pod);
  const e = effect(pod, leaf);
  return `<div class="pf-left"><div class="pf-edit" data-part="edit" style="--lines:${text.split("\n").length}"><div class="pf-scale"><pre data-part="marked" aria-hidden="true">${markedHtml(text, leaves, leaf)}</pre><textarea name="yaml" aria-label="A pod’s resources, as YAML" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off" maxlength="4000" disabled>${esc(text)}</textarea></div></div>
<p class="pf-words" data-part="words" aria-live="polite">${wordsHtml(pod, now, leaf, e)}</p>
<p class="pf-do"><button type="button" name="delete" disabled>${esc(deleteText(leaf))}</button><button type="button" name="type" class="pf-touch" aria-pressed="false" disabled>Type</button><button type="button" name="again" disabled hidden>Put it all back</button></p></div>
<div class="pf-files" data-part="files">${filesHtml(now, e.after)}</div>`;
}
export { PODS };
