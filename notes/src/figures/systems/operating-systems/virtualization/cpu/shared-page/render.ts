import { count } from "#lib/format.ts";
import { CAUSES, JOBS, MOST, RUNS, THINGS, total, type Cause, type Job, type Run, type Thing } from "./model.ts";

const JOB: Record<Job, string> = {
  clock: "Read the clock 1,000 times",
  turns: "Two threads on the same processor take turns 500 times",
  sleep: "Sleep for a millisecond, 200 times",
};
const CAUSE: Record<Cause, string> = { read: "read the clock", send: "send an interrupt", done: "mark it handled", halt: "halt", timer: "set a timer", arrive: "be interrupted" };

export const SAY: Record<"usual" | Thing, string> = {
  usual: "The usual configuration of Linux on KVM. Press an item to move it to the other side, one at a time.",
  clock: "The guest has to read a timer chip that QEMU emulates, so every clock read exits as far as QEMU. The threads that take turns never read the clock, but their kernel does when it switches between them.",
  eoi: "The guest marks each interrupt it has handled in the interrupt controller. KVM emulates the controller, so each mark now takes an exit.",
  wait: "An idle processor now loops for a while before it halts. Almost all halts are gone, but the total hardly changes, because the timer’s interrupt now has to stop a running guest.",
  cpuid: "This item can’t be moved. The processor leaves the guest at every cpuid, whatever the two sides share.",
};

export function board(moved: Thing | null): string {
  return THINGS.map((t) => {
    const shared = t.shared !== (t.id === moved && t.id !== "cpuid");
    const stuck = t.id === "cpuid" && moved === "cpuid";
    return `<li class="cs-thing${shared ? " cs-shared" : ""}${stuck ? " cs-stuck" : ""}"><button type="button" data-thing="${t.id}" aria-pressed="${t.id === moved}">${t.name}<span class="cs-sr">, ${shared ? "within the guest’s reach" : "only with the hypervisor"}</span></button></li>`;
  }).join("");
}

export function bars(run: Run): string {
  return JOBS.map((j) => {
    const c = RUNS[run][j];
    const u = RUNS.usual[j];
    const n = total(c);
    const pct = (x: number) => `${((100 * x) / MOST).toFixed(2)}%`;
    const causes = CAUSES.filter((k) => c[k] >= 10 || u[k] >= 10)
      .map((k) => `<span${run !== "usual" && Math.abs(c[k] - u[k]) > 0.25 * Math.max(c[k], u[k]) ? ' class="cs-changed"' : ""}>${CAUSE[k]} <b>${count(c[k])}</b></span>`)
      .join("");
    return `<li><p class="cs-job">${JOB[j]}</p><div class="cs-line"><span class="cs-bar"><i class="cs-kvm" style="width:${pct(n - c.read)}"></i><i class="cs-out" style="width:${pct(c.read)}"></i><i class="cs-was" style="left:${pct(total(u))}"></i></span><b class="cs-total">${count(n)}</b></div><p class="cs-causes">${causes}</p></li>`;
  }).join("");
}

export function render(): string {
  return `<div class="cs-sides"><b>Held by the hypervisor</b><b>Within the guest’s reach</b></div>
<ul class="cs-board" data-part="board">${board(null).replaceAll("<button ", "<button disabled ")}</ul>
<p class="cs-say" data-part="say" aria-live="polite">${SAY.usual}</p>
<ul class="cs-bars" data-part="bars">${bars("usual")}</ul>
<p class="cs-key"><span><i class="cs-kvm"></i> exits that KVM dealt with</span><span><i class="cs-out"></i> went on to QEMU</span><span><i class="cs-was"></i> the usual count</span></p>`;
}
