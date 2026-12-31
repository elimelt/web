// Markup: a row per lock with one cell per request, in the order served.

import { LOCKS, MAX, handover, type Lock } from "./model.ts";

export const START = 4;
const NAMES: Record<Lock, string> = { tas: "test-and-set", ttas: "test-and-test-and-set", ticket: "ticket", mcs: "MCS" };
const KIND = { U: "unlock", r: "load", x: "exchange" } as const;

export const summary = (lock: Lock, waiters: number): string => {
  const { entered, total } = handover(lock, waiters);
  return `next owner in after <b>${entered}</b>, ${total === null ? "<b>no end</b>" : `<b>${total}</b> in all`}`;
};

export function rowsHtml(waiters: number): string {
  return LOCKS.map((lock) => {
    const { requests, entered, total } = handover(lock, waiters);
    const cells = requests.map(({ kind, core }, i) => `<span class="sh-cell sh-${kind}${i === entered - 1 ? " sh-in" : ""}">${kind === "U" ? "U" : core}</span>`).join("");
    const said = requests.map(({ kind, core }) => (kind === "U" ? "unlock" : `${KIND[kind]} by ${core}`)).join(", ");
    return `<div class="sh-row"><p class="sh-head"><span class="sh-name">${NAMES[lock]}</span><span class="sh-sum">${summary(lock, waiters)}</span></p><div class="sh-cells" role="img" aria-label="${said}${total === null ? ", and so on" : ""}">${cells}${total === null ? '<span class="sh-more">…</span>' : ""}</div></div>`;
  }).join("");
}

export function render(): string {
  return `<label class="sh-n"><span>waiting threads: <output data-part="count">${START}</output></span><input type="range" name="waiters" min="1" max="${MAX}" step="1" value="${START}" disabled></label>
<div data-part="rows">${rowsHtml(START)}</div>
<p class="sh-key"><span><i class="sh-cell sh-U">U</i> unlocking store</span><span><i class="sh-cell sh-r">2</i> load by waiter 2</span><span><i class="sh-cell sh-x">2</i> exchange by waiter 2</span><span><i class="sh-cell sh-in">1</i> lets waiter 1 in</span></p>`;
}
