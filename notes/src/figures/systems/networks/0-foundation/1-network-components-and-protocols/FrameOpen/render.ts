// Markup of the frame being opened: the headers read so far, the bytes that
// are left, and the protocols that could be tried on them.

import { esc } from "#lib/format.ts";
import { FRAMES } from "../frames.ts";
import { NAME, TABLES, hand, open, parse, type Id, type Layer, type Span, type State, type Table } from "./model.ts";

/** Colour says how far in a reader sits: the cable, then what each kind of number names. */
export const KIND: Record<Id, string> = {
  ethernet: "orange", arp: "blue", ipv4: "blue", ipv6: "blue", icmp: "green", tcp: "green", udp: "green",
  vxlan: "purple", dns: "purple", ntp: "purple", web: "purple", mail: "purple", dnstcp: "purple",
};
const hex = (x: number): string => x.toString(16).padStart(2, "0");
const inside = (i: number, s?: Span): boolean => !!s && i >= s[0] && i < s[0] + s[1];

function bytes(b: number[], mark: (i: number) => string): string {
  let out = "", was = "";
  b.forEach((x, i) => {
    const c = mark(i);
    if (c !== was) out += (was ? "</b>" : "") + (i ? " " : "") + (c ? `<b class="${c}">` : "");
    else if (i) out += " ";
    out += hex(x);
    was = c;
  });
  return out + (was ? "</b>" : "");
}

function row(frame: number[], l: Layer, last: boolean): string {
  const own = frame.slice(l.start, last ? l.end : l.start + l.header);
  const key: Span | undefined = l.reading.next && [l.reading.next.at, l.reading.next.length];
  return `<li class="fo-row" style="--fo: var(--c-${KIND[l.id]})"><span class="fo-name">${NAME[l.id]}</span><code class="fo-bytes">${bytes(own, (i) => (inside(i, key) ? "fo-key" : ""))}</code><span class="fo-says">${esc(l.reading.says).replace(/(\w\w:){5}\w\w/g, '<span class="fo-whole">$&</span>')}</span></li>`;
}

export const layersOf = (s: State): Layer[] => open(FRAMES[s.frame]);

const numberOf = (table: Table, v: number): string => (table === "ethertype" ? v.toString(16).padStart(4, "0").replace(/^(..)/, "$1 ") : String(v));

/** "TCP", "the web server" */
const called = (id: Id): string => (/ server$/.test(NAME[id]) ? `the ${NAME[id].replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` : NAME[id]);

/** What the highlighted number stands for: "is 17, the protocol number of UDP." */
function meaning(table: Table, value: number): string {
  const who = called(TABLES[table].find(([v]) => v === value)![1]);
  if (table === "ethertype") return `is the EtherType of ${who}.`;
  return table === "protocol" ? `is ${value > 9 ? `${value}, ` : ""}the protocol number of ${who}.` : `is port ${value}, for ${who}.`;
}

/** "TCP is 6." */
function registered(table: Table, id: Id): string {
  const [value] = TABLES[table].find(([, x]) => x === id)!;
  return `${called(id).replace(/^the/, "The")} is ${table === "udp" || table === "tcp" ? "port " : ""}${numberOf(table, value)}.`;
}

/** The sentence below the buttons. */
export function said(s: State): string {
  const layers = layersOf(s), next = layers[s.open - 1].reading.next;
  if (s.wrong && next) return `${hand(layers, FRAMES[s.frame], s.open - 1, s.wrong).says} (${registered(next.table, s.wrong)})`;
  if (next) return "If you choose another protocol, the field that doesn't match is marked.";
  return END[layers[s.open - 1].id] ?? "";
}

const END: Partial<Record<Id, string>> = {
  arp: "The kernel replies to this request itself.",
  icmp: "The kernel replies to this request itself.",
  dns: "These bytes go to the program that listens on port 53.",
  web: "These bytes go to the program that listens on port 80.",
};

export function body(s: State): string {
  const frame = FRAMES[s.frame], layers = layersOf(s), done = s.open >= layers.length;
  const l = layers[s.open - 1], next = l.reading.next;
  const rows = layers.slice(0, s.open).map((x, i) => row(frame, x, i === layers.length - 1)).join("");
  if (done || !next) {
    return `<ol class="fo-rows">${rows}</ol><div class="fo-who fo-end"><button type="button" class="fo-button" data-step>Parse one header at a time</button></div>`;
  }
  const rest = frame.slice(l.start + l.header, l.end);
  const r = s.wrong && hand(layers, frame, s.open - 1, s.wrong);
  const mark = (i: number): string => (r && inside(i, r.bad) ? "fo-bad" : r && r.read.some((x) => inside(i, x)) ? "fo-read" : "");
  const key = frame.slice(l.start + next.at, l.start + next.at + next.length).map(hex).join(" ");
  const who = TABLES[next.table].map(([, id]) => `<button type="button" class="fo-button${id === s.wrong ? " fo-tried" : ""}" data-id="${id}">${NAME[id]}</button>`).join("");
  return `<ol class="fo-rows">${rows}<li class="fo-row fo-rest"><span class="fo-name">${rest.length} bytes left, <span class="fo-whole">in hex</span></span><code class="fo-bytes">${bytes(rest, mark)}</code></li></ol>
<p class="fo-ask"><b class="fo-key" style="--fo: var(--c-${KIND[l.id]})">${key}</b> ${meaning(next.table, next.value)} Parse the rest as:</p><div class="fo-who">${who}</div>`;
}

export const START = "1 all";

export function render(): string {
  const s = parse(START, FRAMES);
  const tabs = FRAMES.map((f, i) => `<button type="button" class="fo-button fo-tab" data-frame="${i}" aria-pressed="${i === s.frame}" aria-label="Frame ${i + 1}, ${f.length} bytes">${i + 1}</button>`).join("");
  return `<div class="fo-pick"><span class="fo-label">Frame</span>${tabs}</div>
<div data-part="body">${body(s)}</div>
<p class="fo-said" data-part="said" aria-live="polite">${esc(said(s))}</p>
<noscript><p>The buttons need JavaScript.</p></noscript>`;
}
