// Markup for the sleep routine. Beside each line stand the orders in which that line catches the new request, one dot an
// order; hollow red ones are orders in which nothing does. Under the code, one order is drawn out from left to right.

import { every, fault, spare, MAX, type Event, type Fault, type Line, type Order, type Result, type Setup } from "./model.ts";

export const CODE: Record<Line, string> = {
  look: "if (avail_idx != last) return;",
  ask: "wake_me = true;",
  mb: "smp_mb();",
  sleep: "sleep_until_kicked();",
};
const CARD: Record<Line, string> = { look: "look at the queue", ask: "ask for a kick", mb: "barrier", sleep: "sleep" };

const WHY: Record<Fault, string> = {
  "no sleep, no look": "Nothing in the routine looks at the queue.",
  "never asks": "The device never asked for a kick, so the driver sent none.",
  "no look after asking": "The driver checked <code>wake_me</code> just before it was set, and the device never looked at the queue again.",
  "device store late": "<code>wake_me = true</code> was still waiting in the device’s store buffer when the driver checked.",
  "driver store late": "The new <code>avail_idx</code> was still waiting in the driver’s store buffer when the device took its last look.",
  "both late": "Each side read before the other could see its store.",
};

export const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The order to show first: one that goes wrong, or else one that a kick saves. */
export function telling(r: Result, lines: Line[]): number {
  const bad = r.orders.findIndex((o) => o.caught === null);
  const kicked = r.orders.findIndex((o) => o.caught === lines.indexOf("sleep"));
  return Math.max(0, bad >= 0 ? bad : kicked);
}

function dots(r: Result, line: number | null, shown: number): string {
  const all = r.orders.map((o, i) => ({ o, i })).filter(({ o }) => o.caught === line);
  return all.map(({ i }) => `<i data-order="${i}" class="${line === null ? "sr-lost" : "sr-got"}${i === shown ? " sr-on" : ""}"></i>`).join("");
}

export function routineHtml(setup: Setup, r: Result, at: number, shown: number, live: boolean): string {
  const off = live ? "" : " disabled";
  const { lines } = setup;
  const many = r.orders.length > 60 ? " sr-many" : "";
  const row = (i: number) => {
    const l = lines[i];
    const lost = l === "sleep" ? dots(r, null, shown) : "";
    const code = l === "sleep" ? `<span class="sr-line"><b>${i + 1}</b><code>${CODE[l]}</code></span>` : `<button type="button" class="sr-line" data-at="${i}" aria-pressed="${i === at}"${off}><b>${i + 1}</b><code>${CODE[l]}</code></button>`;
    return `<li class="${i === at ? "sr-at" : ""}">${code}<button type="button" class="sr-out" data-out="${i}" aria-label="Take out line ${i + 1}"${off}>×</button><span class="sr-dots${many}">${dots(r, i, shown)}${lost}</span></li>`;
  };
  const head = `<li class="sr-head${at < 0 ? " sr-at" : ""}"><button type="button" class="sr-line" data-at="-1" aria-pressed="${at < 0}"${off}><code>wait_for_work() {</code></button></li>`;
  const foot = `<li class="sr-head"><span class="sr-line"><code>}</code></span><span></span><span class="sr-dots${many}">${r.sleeps ? "" : dots(r, null, shown)}</span></li>`;
  return head + lines.map((_, i) => row(i)).join("") + foot;
}

export function cardsHtml(setup: Setup, live: boolean): string {
  const cards: Line[] = setup.late ? ["look", "ask", "mb", "sleep"] : ["look", "ask", "sleep"];
  const no = (l: Line) => (l === "sleep" && setup.lines.includes("sleep")) || setup.lines.length >= MAX;
  return cards.map((l) => `<button type="button" data-card="${l}" aria-disabled="${no(l)}"${live ? "" : " disabled"}>${CARD[l]}</button>`).join("");
}

export function driverHtml(setup: Setup, live: boolean): string {
  const mb = setup.late
    ? `<button type="button" class="sr-line sr-mb" name="driver-mb" aria-pressed="${setup.driverMb}" aria-label="The driver’s barrier"${live ? "" : " disabled"}><code>smp_mb();</code><span aria-hidden="true">${setup.driverMb ? "×" : "+"}</span></button>`
    : "";
  return `<li class="sr-head"><code>post() {</code></li><li><code>avail_idx++;</code></li>${mb && `<li>${mb}</li>`}<li><code>if (wake_me) kick();</code></li><li class="sr-head"><code>}</code></li>`;
}

function words(e: Event, o: Order, sleeps: boolean): [string, string] {
  if (e.act === "look") return ["looks", e.found ? "finds it" : "nothing"];
  if (e.act === "ask") return ["asks", ""];
  if (e.act === "post") return ["posts", ""];
  if (e.act === "check") return ["checks", e.found ? "asked, so it kicks" : "not asked"];
  if (o.caught === null && sleeps) return ["sleeps", "for good"];
  return ["sleeps", e.found ? "kick is there" : "till the kick"];
}

export function orderHtml(r: Result, shown: number): string {
  const o = r.orders[shown];
  const n = o.events.length;
  const cells = o.events
    .map((e, i) => {
      const [what, more] = words(e, o, r.sleeps);
      const bad = o.caught === null && e.act === "sleep";
      const good = (e.act === "look" && e.found) || (e.act === "sleep" && !bad);
      const held = e.wait ? `<span class="sr-held sr-held-${e.who}" style="grid-column:${i + 2}/span ${e.wait + 1}">not visible yet</span>` : "";
      return `<span class="sr-ev sr-${e.who}${bad ? " sr-bad" : good ? " sr-good" : ""}" style="grid-column:${i + 2}"><b>${what}</b>${more ? `<small>${more}</small>` : ""}</span>${held}`;
    })
    .join("");
  return `<div class="sr-time" style="--n:${n}"><span class="sr-lane sr-lane-device">device</span><span class="sr-lane sr-lane-driver">driver</span>${cells}</div>`;
}

export function sayHtml(setup: Setup, r: Result): string {
  const n = r.orders.length;
  if (!r.sleeps && r.looks) return "<b>Never wrong, and never asleep.</b> This device goes round and round, looks each time, and keeps a processor busy.";
  if (!r.sleeps) return `<b class="sr-no">The request is never seen.</b> ${WHY[fault(setup)]}`;
  if (r.stranded) return `<b class="sr-no">In ${r.stranded} of ${count(n, "order")} the device sleeps beside a request.</b> ${WHY[fault(setup)]}`;
  const i = spare(setup);
  return `<b class="sr-ok">Right in all ${n} orders.</b> ${i < 0 ? "No line can go." : `It would still be right without line ${i + 1}.`}`;
}

export const whichHtml = (r: Result, shown: number): string => `Order ${shown + 1} of ${r.orders.length}`;

export function render(setup: Setup): string {
  const r = every(setup);
  const shown = telling(r, setup.lines);
  const at = setup.lines.findLastIndex((l) => l !== "sleep");
  return `<div class="sr-code"><div><p class="sr-name">The device, out of work</p><ol class="sr-routine" data-part="routine">${routineHtml(setup, r, at, shown, false)}</ol>
<p class="sr-cards"><span>Put in after the marked line:</span> <span data-part="cards">${cardsHtml(setup, false)}</span></p></div>
<div><p class="sr-name">The driver, with one request</p><ol class="sr-driver" data-part="driver">${driverHtml(setup, false)}</ol></div></div>
<p class="sr-key">Each dot is one order, beside the line that gets the request served. A hollow red one is an order in which nothing does.</p>
<p class="sr-say" data-part="say" aria-live="polite">${sayHtml(setup, r)}</p>
<div class="sr-order"><p class="sr-which"><span data-part="which">${whichHtml(r, shown)}</span> <button type="button" name="back" aria-label="The order before" disabled>‹</button><button type="button" name="next" aria-label="The next order" disabled>›</button></p>
<div data-part="order">${orderHtml(r, shown)}</div></div>`;
}
