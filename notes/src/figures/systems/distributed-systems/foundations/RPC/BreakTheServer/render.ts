// The drawing: the client's lane on the left, the server's on the right, time
// going down. Every place where something can fail is a small button.

import { esc } from "#lib/format.ts";
import { AMOUNT, type Attempt, type Fault, type Kind, type Run, SENDS, SERVERS, START, broken, judge } from "./model.ts";

const W = 340;
const CLIENT = 52;
const SERVER = 178;
const ROW = 26;
const SLANT = 14;
const TOP = 30;

const text = (x: number, y: number, s: string, cls = "", anchor = "start") => `<text x="${x}" y="${y}" text-anchor="${anchor}"${cls ? ` class="${cls}"` : ""}>${esc(s)}</text>`;
const line = (x1: number, y1: number, x2: number, y2: number, cls: string) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`;

/** A button on the drawing. The mark is a cross on a message and a bolt on the server. */
function cut(send: number, fault: Fault, x: number, y: number, on: boolean, label: string): string {
  const mark = fault.startsWith("crash") ? `<path d="M1.6 -5 L-3 1 H0 L-1.6 5 L3 -1 H0 Z"/>` : `<path class="x" d="M-3 -3 L3 3 M3 -3 L-3 3"/>`;
  return `<g class="cut" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(label)}" data-cut="${send}|${fault}" transform="translate(${x} ${y})"><rect x="-20" y="-13" width="40" height="26"/><circle r="8.5"/>${mark}</g>`;
}

const HEAD = (x: number, y: number, dir: 1 | -1) => `<path class="head" d="M0 0 L${-7 * dir} -5 L${-7 * dir} 3 Z" transform="translate(${x} ${y}) rotate(${6 * dir})"/>`;

function arrow(y: number, toServer: boolean, lost: boolean): string {
  const [a, b] = toServer ? [CLIENT, SERVER] : [SERVER, CLIENT];
  const mid = (a + b) / 2;
  if (lost) return line(a, y, mid, y + SLANT / 2, "msg") + line(mid, y + SLANT / 2, b, y + SLANT, "gone");
  return line(a, y, b, y + SLANT, "msg") + HEAD(b, y + SLANT, toServer ? 1 : -1);
}

const WHERE: Record<Kind, string> = {
  begin: "before the transaction begins",
  check: "before it looks for the id",
  pay: "before the payment",
  note: "before the record is saved",
  commit: "before the commit",
  return: "before the reply",
};

export function drawing(r: Run): string {
  const out: string[] = [];
  let y = TOP;
  for (const [i, a] of r.attempts.entries()) {
    const nth = ["first", "second", "third"][i];
    const start = y;
    out.push(text((CLIENT + SERVER) / 2, y - 5, `pay(7f, ana, ${AMOUNT})`, "call", "middle"));
    out.push(arrow(y, true, a.fault === "request"));
    const middle = (CLIENT + SERVER) / 2;
    out.push(cut(i, "request", middle, y + SLANT / 2, a.fault === "request", `Lose the ${nth} request`));
    y += SLANT;
    if (a.fault !== "request") y = serverWork(out, a, i, nth, y);
    const end = y;
    if (a.fault === "ok") {
      out.push(line(CLIENT, start, CLIENT, end, "wait"));
      out.push(text(CLIENT - 8, end + 5, `${r.reply}`, "got", "end"));
      y = end;
      break;
    }
    // The client's timer, then the next send.
    const timer = Math.max(end + 14, start + 44);
    out.push(line(CLIENT, start, CLIENT, timer, "wait"));
    out.push(text(CLIENT - 8, (start + timer) / 2 + 4, "0.2 s", "timer", "end"));
    y = timer + (i + 1 < r.attempts.length ? 30 : 18);
    if (i + 1 === r.attempts.length) out.push(text(CLIENT - 44, y, "TimeoutError", "got"));
  }
  const height = y + 14;
  const lanes = line(CLIENT, 12, CLIENT, height - (r.reply === null ? 26 : 14), "lane") + serverLane(r, height - 14);
  const title = text(CLIENT, 9, "client", "who", "middle") + text(SERVER, 9, "server", "who", "middle");
  return `<svg viewBox="0 -4 ${W} ${height + 4}" role="group" aria-label="One payment between a client and a server, time going down">${title}${lanes}${out.join("")}</svg>`;
}

/** The lane is drawn whole; dead time is covered by a dashed piece from serverWork. */
const serverLane = (_: Run, bottom: number) => line(SERVER, 12, SERVER, bottom, "lane");

function serverWork(out: string[], a: Attempt, i: number, nth: string, top: number): number {
  const crash = a.fault.startsWith("crash:") ? (a.fault.slice(6) as Kind) : null;
  let y = top + 26;
  const buttons: string[] = [];
  out.push(line(SERVER, top, SERVER, y - 13 + a.steps.length * ROW, "busy"));
  for (const s of a.steps) {
    buttons.push(cut(i, `crash:${s.kind}`, SERVER, y - 13, false, `Cut the server's power ${WHERE[s.kind]}, ${nth} request`));
    out.push(text(SERVER + 16, y + 4, s.text, `step ${s.kind}`));
    y += ROW;
  }
  if (crash) {
    buttons.push(cut(i, a.fault, SERVER, y - 13, true, `Cut the server's power ${WHERE[crash]}, ${nth} request`));
    out.push(text(SERVER + 16, y - 3, a.lost ? `power failure, ${a.lost === "undone" ? `ana: ${a.balance}` : "record lost"}` : "power failure", "dead"));
    out.push(line(SERVER, y - 4, SERVER, y + 24, "down"), ...buttons);
    return y - 4;
  }
  const lost = a.fault === "reply";
  y -= 10;
  out.push(arrow(y, false, lost), ...buttons, cut(i, "reply", (CLIENT + SERVER) / 2, y + SLANT / 2, lost, `Lose the ${nth} reply`));
  return y + SLANT;
}

export function verdictHtml(r: Run): string {
  const v = judge(r);
  const left = `Ana had ${START} and has <b>${r.balance}</b>.`;
  const says = {
    once: "Paid once, and the client was told so.",
    twice: "Ana paid twice.",
    false: "The client was told that Ana paid, but she didn’t.",
    "unsure-paid": "The client gave up and can’t tell whether Ana paid. She did.",
    "unsure-not": "The client gave up and can’t tell whether Ana paid. She didn’t.",
    "unsure-twice": `The client gave up, and Ana paid ${(START - r.balance) / AMOUNT} times.`,
  }[v];
  return `<b class="${broken(v) ? "bad" : ""}">${says}</b> ${v === "false" ? `She still has <b>${r.balance}</b>.` : left}`;
}

/** The first server after a lost reply, which makes Ana pay twice. */
export const OPENING: { server: number; faults: Fault[] } = { server: 0, faults: ["reply"] };
/** Whether some schedule breaks the server; the test checks it against the recorded runs. */
export const FAILS = [true, true, true, true, false];

export function tabsHtml(server: number): string {
  return SERVERS.map(
    (s, i) =>
      `<button type="button" data-server="${i}" aria-pressed="${i === server}"${FAILS[i] ? ' class="fell"' : ""}><span class="no">${i + 1}</span> <span class="name">${s.name}</span> <span class="state">${FAILS[i] ? "can fail" : "never failed"}</span></button>`,
  ).join("");
}
export { SENDS };
