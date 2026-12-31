// Time runs down. One lane for each way of running the section.
import { AFTER, CLI, RESTORE, STEPS, WAYS, run, type Arrival, type Restore, type Way } from "./model.ts";

export const START: { restore: Restore; arrives: Arrival } = { restore: "popf", arrives: 3 };
const NAME: Record<Way, string> = { bare: "bare machine", trap: "trap only", translated: "translated", xen: "Xen", hardware: "hardware" };

/** What an instruction became, where that isn't "it ran". */
function words(way: Way, restore: Restore, step: number, calls: boolean): string {
  const stop = (s: string) => `<b class="vf-in">${s}</b>`;
  if (way === "trap") {
    if (step === CLI || (step === RESTORE && restore === "sti")) return stop("traps");
    if (step === RESTORE) return `<b class="vf-lost">ignored</b>`;
  }
  if (way === "translated") {
    if (step === 0) return "patched";
    if (step === CLI) return "store";
    if (step === RESTORE) return "store, check";
  }
  if (way === "xen") {
    if (step === 0) return "load";
    if (step === CLI) return "store";
    if (step === RESTORE) return calls ? `store, check, ${stop("call")}` : "store, check";
  }
  if (way === "hardware" && step === RESTORE && calls) return stop("exit");
  return "";
}

export function lane(way: Way, restore: Restore, arrives: Arrival): string {
  const { heard, entries, stuck } = run(way, restore, arrives);
  const calls = entries.some((e) => e.why === "hypercall" || e.why === "window");
  const cells = [...STEPS[restore].keys(), AFTER].map((i) => `<li><span>${words(way, restore, i, calls)}</span></li>`).join("");
  const at = (i: number) => `style="--at:${i}"`;
  const arrival = arrives === null ? "" : `<i class="vf-arrival${way === "bare" ? "" : " vf-enters"}" ${at(arrives)}></i>`;
  const waiting = arrives === null || heard === arrives ? "" : `<i class="vf-wait" style="--at:${arrives};--to:${heard ?? AFTER + 0.75}"></i>`;
  const end = arrives === null ? "" : heard === null ? `<b class="vf-never" ${at(AFTER + 0.75)}>never</b>` : `<b class="vf-heard" ${at(heard)}>handled</b>`;
  return `<i class="vf-off${stuck ? " vf-stuck" : ""}"></i><ol>${cells}</ol>${waiting}${arrival}${end}`;
}

export const entered = (way: Way, restore: Restore, arrives: Arrival): string => (way === "bare" ? "" : String(run(way, restore, arrives).entries.length));

export function sentence(restore: Restore, arrives: Arrival): string {
  const stuck = run("trap", restore, arrives).stuck;
  if (arrives === null) return `No interrupt arrives. Only the trap-and-emulate hypervisor is entered${restore === "sti" ? ", twice" : ""}.${stuck ? " Its record of the flag stays off." : ""}`;
  if (arrives <= CLI) return `Interrupts are on, so all five lanes handle it at once.${stuck ? " With trap only, no later interrupt is delivered, because the record of the flag stays off." : ""}`;
  if (arrives <= RESTORE) return stuck ? "In four lanes the interrupt is handled as soon as the flag is on again. With trap only, popf is ignored, and the interrupt is never handled." : "All five lanes handle it right after sti.";
  return stuck ? "The section is over, and four lanes handle the interrupt at once. With trap only, it is never handled." : "The section is over, and all five lanes handle it at once.";
}

export const label = (i: Arrival): string => (i === null ? "No interrupt" : i === AFTER ? "The interrupt arrives after the section" : `The interrupt arrives before step ${i + 1}`);

export function code(restore: Restore): string {
  return [...STEPS[restore].map((s) => `<li><code>${s}</code></li>`), "<li>more work</li>"].join("");
}

export function render(): string {
  const { restore, arrives } = START;
  const radio = (i: Arrival) => `<input type="radio" name="vf-arrives" value="${i ?? "none"}" aria-label="${label(i)}"${i === arrives ? " checked" : ""} disabled${i === null ? "" : ` style="--at:${i}"`}>`;
  const choice = (r: Restore) => `<label><input type="radio" name="vf-restore" value="${r}"${r === restore ? " checked" : ""} disabled><code>${r}</code></label>`;
  return `<div class="vf-pick" role="radiogroup" aria-label="How the guest turns interrupts on again">The guest turns interrupts back on with ${choice("popf")} ${choice("sti")}</div>
<div class="vf-board">
<div class="vf-col vf-code"><div class="vf-name">interrupt arrives</div><div class="vf-body" role="radiogroup" aria-label="When the interrupt arrives"><ol data-part="code">${code(restore)}</ol>${[0, 1, 2, 3, 4, 5, 6].map(radio).join("")}</div><div class="vf-sum">hypervisor entered</div></div>
${WAYS.map((w) => `<div class="vf-col"><div class="vf-name">${NAME[w]}</div><div class="vf-body" data-lane="${w}">${lane(w, restore, arrives)}</div><div class="vf-sum" data-sum="${w}">${entered(w, restore, arrives)}</div></div>`).join("")}
</div>
<label class="vf-none">${radio(null)} no interrupt</label>
<p class="vf-say" data-part="say" aria-live="polite">${sentence(restore, arrives)}</p>
<p class="vf-key"><span><i class="vf-k-off"></i>flag recorded as off</span> <span><i class="vf-k-in"></i>hypervisor entered</span></p>`;
}
