// Markup for the probe bench: the path with one probe drawn on it, the
// controls, and what has been sent so far.

import { HOPS, MAX, MIN, OPENING, SERVER, STEP, TTLS, bracket, cut, hop, learn, parse, quote, send, type Answer, type Known, type Probe, type Shot } from "./model.ts";

const n = (x: number): string => x.toLocaleString("en-US");

/** What a message says, in a few words. */
export function meaning(a: Answer): string {
  if (a.type === 0) return "Echo reply";
  if (a.type === 11) return "Time exceeded";
  return a.code === 4 ? `Too big, limit ${n(a.mtu)}` : "Port unreachable";
}

export function nodesHtml(known: Known, shot: Shot | null): string {
  const at = shot?.answer ? hop(shot.answer) : -1;
  const node = (i: number, name: string, sub: string | null) => `<li class="ib-node${i === at ? " ib-at" : ""}${sub ? "" : " ib-unknown"}"><b>${name}</b><span>${sub ?? "?"}</span></li>`;
  return node(0, "you", "10.0.1.1") + known.names.map((name, i) => node(i + 1, `router ${i + 1}`, name)).join("") + node(HOPS, "server", SERVER);
}

export function shotHtml(shot: Shot | null): string {
  if (!shot) return "";
  const { probe, answer: a } = shot;
  const end = a ? hop(a) : 0;
  const arrived = a?.from === SERVER;
  // Without an answer nobody can say how far the probe got: dashes as far as
  // its TTL allows, and a question mark on each link after the first.
  const reach = a ? end : Math.min(probe.ttl, HOPS);
  const out = Array.from({ length: HOPS }, (_, i) => {
    const on = i < reach;
    const mark = a && i === end - 1 ? `<b class="ib-end ${arrived ? "ib-in" : "ib-dead"}">${arrived ? "✓" : "✗"}</b>` : "";
    return `<i class="${on ? (a ? "ib-on" : "ib-lost") : ""}" style="--i:${i}">${on ? `<span>${a || i === 0 ? `TTL ${probe.ttl - i}` : "?"}</span>` : ""}${mark}</i>`;
  }).join("");
  const back = Array.from({ length: HOPS }, (_, i) => `<i class="${i < end ? "ib-back" : ""}${i === 0 && a ? " ib-home" : ""}" style="--i:${2 * end - 1 - i}"></i>`).join("");
  return `<div class="ib-line" aria-hidden="true">${out}</div><div class="ib-line ib-return" aria-hidden="true">${back}</div>`;
}

export function saidHtml(shot: Shot | null): string {
  if (!shot) return "";
  const { probe, answer: a } = shot;
  if (!a) return `<b>Nothing came back.</b> <span>The dashes show how far it may have got. The probe was lost, or its answer was, or nobody sent one.</span>`;
  const q = quote(probe, a);
  const detail = cut(probe, a)
    ? "The probe arrived in pieces, cut on the way, and the server put them together."
    : !q
    ? "It returns the probe’s own data."
    : q.piece
      ? `It quotes ${n(q.bytes)} bytes of a ${n(q.length)}-byte piece: the probe had been cut on the way.`
      : `It quotes ${q.bytes === q.length ? "the whole probe" : `${n(q.bytes)} bytes (Linux’s limit) of the probe`}, which arrived with TTL ${q.ttl}.`;
  const who = a.mtu ? `<b>Too big</b> from ${a.from}, whose next link takes ${n(a.mtu)} bytes.` : `<b>${meaning(a)}</b> from ${a.from}.`;
  return `${who} <span>${detail}</span>`;
}

/** A search by halves takes seven probes. */
const ROWS = 7;
export function logHtml(shots: Shot[]): string {
  const rows = shots.slice(-ROWS).map((s) => `<tr><td>${s.probe.kind === "udp" ? "UDP" : "Echo"}</td><td>${s.probe.ttl}</td><td>${n(s.probe.size)}</td><td>${s.probe.df ? "DF" : ""}</td><td class="${s.answer ? "" : "ib-star"}">${s.answer ? `<span>${s.answer.from}</span> ${meaning(s.answer)}` : "*"}</td></tr>`);
  return rows.join("");
}

/** Where a size sits on the slider. */
const place = (size: number): string => `${((100 * (size - MIN)) / (MAX - MIN)).toFixed(2)}%`;
/** A thin stroke for each size sent, and two bars: up to the largest that fits, and from the smallest that doesn't. */
export function marksHtml(known: Known): string {
  const [fits, not] = bracket(known.sizes);
  const strokes = known.sizes.map(([size, ok]) => `<i class="${ok ? "ib-in" : "ib-dead"}" style="left:${place(size)}"></i>`).join("");
  return `${fits === null ? "" : `<b class="ib-in" style="left:0;width:${place(fits)}"><span>✓</span></b>`}${not === null ? "" : `<b class="ib-dead" style="left:${place(not)};right:0"><span>✗</span></b>`}${strokes}`;
}

export function bracketText(known: Known, last?: Probe): string {
  if (last?.df && last.ttl < HOPS) return `No mark: with TTL ${last.ttl} no probe arrives, whatever its size.`;
  const [fits, not] = bracket(known.sizes);
  if (fits === null && not === null) return "With Don’t Fragment on, each size you send leaves a mark here.";
  if (fits !== null && not === fits + STEP) return `Found: this path takes ${n(fits)} bytes, and not ${n(not)}.`;
  return `Largest that arrived uncut: ${fits === null ? "none yet" : n(fits)}. Smallest that didn’t: ${not === null ? "none yet" : n(not)}.`;
}

export function render(): string {
  const shots = parse(OPENING).map(send);
  const shot = shots.at(-1)!;
  const { probe } = shot;
  const known = learn(shots);
  const radio = (name: string, value: string | number, on: boolean, label = `${value}`) => `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""} disabled><span>${label}</span></label>`;
  const set = (name: string, label: string, options: string) => `<div class="ib-set ib-${name}" role="radiogroup" aria-label="${label}"><span class="ib-legend">${label}</span>${options}</div>`;
  return `<ol class="ib-nodes" data-part="nodes">${nodesHtml(known, shot)}</ol>
<div class="ib-shot" data-part="shot">${shotHtml(shot)}</div>
<p class="ib-said" data-part="said" aria-live="polite">${saidHtml(shot)}</p>
<form class="ib-form" data-part="form">
${set("path", "Path", radio("path", "a", !probe.quiet, "A") + radio("path", "b", probe.quiet, "B, router 2 silent"))}
${set("ttl", "TTL", TTLS.map((t) => radio("ttl", t, t === probe.ttl)).join(""))}
${set("kind", "Probe", radio("kind", "udp", probe.kind === "udp", "UDP") + radio("kind", "echo", probe.kind === "echo", "Echo"))}
<div class="ib-size"><span class="ib-legend">Size</span><input type="range" name="size" min="${MIN}" max="${MAX}" step="${STEP}" value="${probe.size}" disabled aria-label="Size in bytes"><output data-part="bytes">${n(probe.size)} bytes</output></div>
<div class="ib-marks" data-part="marks" aria-hidden="true">${marksHtml(known)}</div>
<p class="ib-bracket" data-part="bracket">${bracketText(known, probe)}</p>
<div class="ib-last"><label class="ib-df"><input type="checkbox" name="df"${probe.df ? " checked" : ""} disabled> Don’t Fragment</label><button class="ib-send" type="submit" data-part="send" disabled>Send</button></div>
</form>
<table class="ib-log"><thead><tr><th>Sent</th><th>TTL</th><th>Bytes</th><th></th><th>Came back</th></tr></thead><tbody data-part="log">${logHtml(shots)}</tbody></table>`;
}
