// Markup for the datagram. The build draws a finished state with it, and the
// browser reuses the pieces that change.
import { esc } from "#lib/format.ts";
import { DATA, DPORT, DST, HOST, LEN, SOCKETS, SPORT, SRC, SUM, address, checksum, question, receive, sent, word, type Hand, type Outcome, type Packet, type State } from "./model.ts";

const hex = (n: number, digits = 4): string => n.toString(16).padStart(digits, "0");
const START = sent();
const bytes = (n: number): string => (n === 1 ? "1 byte" : `${n} bytes`);

/** Where each editable word starts. The last one is a single byte. */
export const WORDS = Array.from({ length: Math.ceil(START.length / 2) }, (_, i) => i * 2);
export const digits = (at: number): number => (at + 1 < START.length ? 4 : 2);
export const shown = (p: Packet, at: number): string => hex(digits(at) === 4 ? word(p, at) : p[at], digits(at));
export const changed = (p: Packet, at: number): boolean => p[at] !== START[at] || p[at + 1] !== START[at + 1];

const char = (c: number): string => (c > 32 && c < 127 ? String.fromCharCode(c) : "·");

/** The checksum is there and doesn't fit. */
export const wrong = (p: Packet): boolean => word(p, SUM) !== 0 && word(p, SUM) !== checksum(p);

/** What a word means, under it. An address has one caption for its two words. */
export function captions(p: Packet): Record<number, string> {
  const sum = word(p, SUM);
  const out: Record<number, string> = {
    [SRC]: address(p, SRC),
    [DST]: address(p, DST),
    [SPORT]: String(word(p, SPORT)),
    [DPORT]: String(word(p, DPORT)),
    [LEN]: String(word(p, LEN)),
    [SUM]: sum === 0 ? "none" : wrong(p) ? "wrong" : "right",
  };
  for (const at of WORDS) if (at === DATA) out[at] = "number";
  else if (at > DATA) out[at] = char(p[at]) + (at + 1 < p.length ? char(p[at + 1]) : "");
  return out;
}

export function verdict(p: Packet, r: Outcome): string {
  const port = word(p, DPORT), n = word(p, LEN);
  const silent = "No error is sent.";
  if (r.why === "delivered") {
    const asks = r.to === 0 ? question(r.data) : null;
    const short = r.data.length < p.length - DATA ? ` Length ends the data after ${bytes(r.data.length)}.` : "";
    const zero = r.unchecked ? " A checksum of zero means that there is none, so nothing was checked." : "";
    const what = asks ? `The name server is asked for <span class="ub-name">${esc(asks)}</span>.` : r.to === 0 ? `The name server gets ${bytes(r.data.length)}, which aren’t a valid query.` : "The source is the address and port that this socket accepts.";
    return `<b class="ub-in">Delivered.</b> ${what}${short}${zero}`;
  }
  if (r.why === "checksum") return `<b class="ub-out">Dropped.</b> The checksum should be ${hex(checksum(p))} and is ${hex(word(p, SUM))}. ${silent}`;
  if (r.why === "length") return `<b class="ub-out">Dropped.</b> ${n < 8 ? `Length counts the header too, so it can't be less than 8.` : `Length says ${bytes(n)}, and only ${p.length - SPORT} arrived.`} ${silent}`;
  if (r.why === "source") return `<b class="ub-out">Dropped.</b> No packet from outside can come from ${address(p, SRC)}. ${silent}`;
  if (r.why === "nobody") {
    const mine = SOCKETS.find((s) => s.port === port && s.peer);
    return mine?.peer ? `<b class="ub-out">Refused.</b> The socket on port ${port} accepts only datagrams from ${mine.peer.addr}, port ${mine.peer.port}.` : `<b class="ub-out">Refused.</b> No socket has port ${port}.`;
  }
  if (r.why === "nowhere") return `<b class="ub-out">Lost.</b> ${address(p, DST)} isn’t the address of any one machine. ${silent}`;
  return `<b>Sent to another machine.</b> ${address(p, DST)} ${r.fault ? `finds the ${r.fault === "source" ? "source address" : r.fault} wrong and drops it. ${silent}` : "receives it, and its checks pass."}`;
}

/** What goes back, and to whom. */
export function back(p: Packet, r: Outcome): string {
  const to = address(p, SRC), port = word(p, SPORT);
  if (r.icmp) return `“port unreachable”, by ICMP, to ${to}`;
  if (r.to === 0) return !port ? "nothing, since port 0 means no replies" : question(r.data) ? `the answer, to ${to}, port ${port}` : "decided by the name server";
  return r.why === "elsewhere" && !r.fault ? "not known here" : "nothing";
}

const box = (p: Packet, at: number, label: string, hand: Hand): string => {
  const cls = ["ub-box", changed(p, at) && at !== SUM && "ub-changed", at === SUM && "ub-sum", at === SUM && wrong(p) && "ub-wrong"].filter(Boolean).join(" ");
  const d = digits(at);
  return `<input type="text" data-at="${at}" value="${shown(p, at)}" maxlength="${d}" size="${d}" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${label}, in hex" class="${cls}"${at === SUM && hand === "sender" ? " readonly" : ""} disabled>`;
};
const cap = (at: number, text: string, name = ""): string => `<span class="ub-cap">${name ? `<span class="ub-field">${name}</span>` : ""}<b class="ub-value" data-cap="${at}">${esc(text)}</b></span>`;

export function render(s: State): string {
  const p = s.packet, r = receive(p), c = captions(p);
  const pair = (at: number, name: string) => `<div class="ub-word ub-pair">${box(p, at, `${name} address, first half`, s.hand)}${box(p, at + 2, `${name} address, second half`, s.hand)}${cap(at, c[at], name)}</div>`;
  const one = (at: number, name: string) => `<div class="ub-word">${box(p, at, name, s.hand)}${cap(at, c[at], name)}</div>`;
  const data = WORDS.filter((at) => at >= DATA).map((at) => `<div class="ub-word ${at === DATA ? "ub-number" : "ub-data"}">${box(p, at, at === DATA ? "the question’s number" : `data from byte ${at - DATA}`, s.hand)}${cap(at, c[at])}</div>`).join("");
  const hand = (value: Hand, text: string) => `<label class="ub-who"><input class="ub-radio" type="radio" name="ub-hand" value="${value}"${s.hand === value ? " checked" : ""} disabled> ${text}</label>`;
  const sockets = SOCKETS.map((k, i) => `<li data-socket="${i}" class="ub-socket${r.to === i ? " ub-got" : ""}"><b class="ub-port">${k.port}</b><span>${k.name}<span class="ub-from">${k.peer ? `only from ${k.peer.addr}, port ${k.peer.port}` : "from anyone"}</span></span></li>`).join("");
  return `<div class="ub-bytes" data-part="bytes">
<div class="ub-group ub-ip"><p class="ub-title">From the IP header</p><div class="ub-row">${pair(SRC, "from")}${pair(DST, "to")}</div></div>
<div class="ub-group"><p class="ub-title">UDP header</p><div class="ub-row">${one(SPORT, "from port")}${one(DPORT, "to port")}${one(LEN, "length")}${one(SUM, "checksum")}</div></div>
<p class="ub-verdict ub-all" data-part="verdict" aria-live="polite">${verdict(p, r)}</p>
<div class="ub-group ub-all"><p class="ub-title">Data</p><div class="ub-row ub-eight">${data}</div></div>
</div>
<fieldset class="ub-hand"><legend class="ub-legend">Edits are made by</legend>${hand("sender", "the sender, which recomputes the checksum")}${hand("wire", "the network, which doesn’t recompute the checksum")}</fieldset>
<div class="ub-host"><p class="ub-title">Ports open on ${HOST}</p><ul class="ub-sockets" data-part="sockets">${sockets}</ul><p class="ub-back">Sent back: <b class="ub-reply" data-part="back">${back(p, r)}</b></p></div>`;
}
