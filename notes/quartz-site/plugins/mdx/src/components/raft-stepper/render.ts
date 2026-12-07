// Markup for the Raft stepper. The build renders the whole figure for its
// preset; the client module redraws the same parts from these functions after
// every step.

import { esc } from "../../shared/format";
import {
  brokenProperties,
  figure8Script,
  figure8Start,
  freeStart,
  IDS,
  kindLabel,
  name,
  PROPERTIES,
  startPreset,
  type Msg,
  type PresetKey,
  type Server,
  type Sim,
} from "./model";

export interface Props {
  preset?: unknown;
}

const W = 360;
const RING_H = 202;
const BOX = { w: 84, h: 46 };
const CENTER: [number, number][] = [
  [180, 27],
  [312, 84],
  [262, 175],
  [98, 175],
  [48, 84],
];

const ROLE: Record<Server["role"], string> = { follower: "follower", precandidate: "pre-vote", candidate: "candidate", leader: "leader" };

/** Term colors cycle through the five series colors. */
export const termClass = (t: number): string => `rt-t${((t - 1) % 5 + 5) % 5}`;

function serverBox(s: Sim, v: Server, selected: number | null): string {
  const [cx, cy] = CENTER[v.id];
  const x = cx - BOX.w / 2;
  const y = cy - BOX.h / 2;
  const cls = ["rt-node", `r-${v.role}`, v.alive ? "" : "down", v.isolated ? "cut" : "", selected === v.id ? "sel" : ""].filter(Boolean).join(" ");
  let bar = "";
  if (v.alive && v.role !== "leader" && Number.isFinite(v.electionDue)) {
    const left = Math.max(0, v.electionDue - s.now);
    const frac = Math.min(1, left / s.opts.electionMax);
    bar = `<rect class="rt-timer-bg" x="${x + 8}" y="${y + BOX.h - 9}" width="${BOX.w - 16}" height="3" rx="1.5"/><rect class="rt-timer" x="${x + 8}" y="${y + BOX.h - 9}" width="${((BOX.w - 16) * frac).toFixed(1)}" height="3" rx="1.5"/>`;
  }
  return (
    `<g class="${cls}" data-server="${v.id}"><rect class="rt-box" x="${x}" y="${y}" width="${BOX.w}" height="${BOX.h}" rx="7"/>` +
    `<text class="rt-name" x="${x + 8}" y="${y + 16}">${name(v.id)}</text><text class="rt-sub" x="${x + BOX.w - 8}" y="${y + 16}" text-anchor="end">term ${v.term}</text>` +
    `<text class="rt-role" x="${x + 8}" y="${y + 31}">${v.alive ? ROLE[v.role] : "down"}</text>${bar}</g>`
  );
}

const msgClass = (m: Msg): string =>
  m.type.startsWith("RequestVote") ? "k-vote" : m.type.startsWith("PreVote") ? "k-pre" : "k-app";
const isReply = (m: Msg): boolean => m.type.endsWith("Reply");

/** Where a link leaves a box: the point on the box edge toward the other center. */
function edge(a: number, b: number): [number, number] {
  const [x1, y1] = CENTER[a];
  const [x2, y2] = CENTER[b];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.min(BOX.w / 2 / Math.abs(dx || 1e-9), BOX.h / 2 / Math.abs(dy || 1e-9));
  return [x1 + dx * t, y1 + dy * t];
}

export function ring(s: Sim, selected: number | null = null): string {
  const parts: string[] = [];
  for (const a of IDS)
    for (const b of IDS) {
      if (a >= b) continue;
      const [x1, y1] = edge(a, b);
      const [x2, y2] = edge(b, a);
      const cut = s.servers[a].isolated || s.servers[b].isolated;
      parts.push(`<line class="rt-link${cut ? " cut" : ""}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
    }
  for (const m of s.msgs) {
    const [x1, y1] = edge(m.from, m.to);
    const [x2, y2] = edge(m.to, m.from);
    const span = Math.max(1, m.due - m.sentAt);
    const f = Math.min(0.88, Math.max(0.12, (s.now - m.sentAt) / span));
    const x = x1 + (x2 - x1) * f;
    const y = y1 + (y2 - y1) * f;
    parts.push(
      `<circle class="rt-dot ${msgClass(m)}${isReply(m) ? " reply" : ""}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2"><title>${name(m.from)} → ${name(m.to)}: ${esc(kindLabel(m))}</title></circle>`,
    );
  }
  for (const v of s.servers) parts.push(serverBox(s, v, selected));
  const label =
    "Five Raft servers. " +
    s.servers
      .map((v) => `${name(v.id)}: ${v.alive ? `${v.role === "precandidate" ? "pre-candidate" : ROLE[v.role]}, term ${v.term}` : "down"}${v.isolated ? ", partitioned" : ""}`)
      .join("; ") +
    `. ${s.msgs.length} message${s.msgs.length === 1 ? "" : "s"} in flight.`;
  return `<svg class="rt-ring" viewBox="0 0 ${W} ${RING_H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

const COLS = 11;
const CELL = 27;
const LABEL_W = 60;
const ROW_H = 25;

export function logGrid(s: Sim): string {
  const maxLen = Math.max(1, ...s.servers.map((v) => v.log.length));
  const cols = Math.min(COLS, maxLen);
  const first = maxLen - cols + 1;
  const h = 18 + ROW_H * 5;
  const parts: string[] = [];
  for (let c = 0; c < cols; c++) {
    const idx = first + c;
    parts.push(`<text class="rt-idx" x="${LABEL_W + c * CELL + CELL / 2}" y="12">${idx}</text>`);
  }
  if (first > 1) parts.push(`<text class="rt-idx" x="${LABEL_W - 6}" y="12" text-anchor="end">…</text>`);
  for (const v of s.servers) {
    const y = 18 + v.id * ROW_H;
    parts.push(`<text class="rt-row${v.alive ? "" : " down"}" x="2" y="${y + 16}">${name(v.id)}<tspan class="rt-commit" dx="4">c=${v.commitIndex}</tspan></text>`);
    for (let c = 0; c < cols; c++) {
      const idx = first + c;
      const e = v.log[idx - 1];
      const x = LABEL_W + c * CELL;
      if (!e) {
        parts.push(`<rect class="rt-empty" x="${x + 1}" y="${y + 1}" width="${CELL - 2}" height="${ROW_H - 3}" rx="3"/>`);
        continue;
      }
      const committed = idx <= v.commitIndex;
      parts.push(
        `<g class="rt-cell ${termClass(e.term)}${committed ? " done" : ""}"><rect x="${x + 1}" y="${y + 1}" width="${CELL - 2}" height="${ROW_H - 3}" rx="3"/>` +
          `<text x="${x + CELL / 2}" y="${y + 15}">${esc(e.cmd)}<tspan class="rt-term" dx="1" dy="3">${e.term}</tspan></text><title>${name(v.id)} index ${idx}: ${esc(e.cmd)}, term ${e.term}${committed ? ", committed here" : ""}</title></g>`,
      );
    }
  }
  const label =
    "Logs. " +
    s.servers.map((v) => `${name(v.id)}: ${v.log.length ? v.log.map((e) => `${e.cmd} term ${e.term}`).join(", ") : "empty"}; commit index ${v.commitIndex}`).join(". ");
  return `<svg class="rt-logs" viewBox="0 0 ${LABEL_W + COLS * CELL} ${h}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function safety(s: Sim): string {
  const broken = brokenProperties(s);
  return PROPERTIES.map((p) => `<span class="${broken.has(p) ? "bad" : "ok"}">${broken.has(p) ? "✗" : "✓"} ${esc(p)}</span>`).join("");
}

export function violations(s: Sim): string {
  return s.violations.length ? `<ul>${s.violations.map((v) => `<li>${esc(v)}</li>`).join("")}</ul>` : "";
}

export function flight(s: Sim): string {
  if (!s.msgs.length) return `<p class="rt-empty-list">No messages in flight.</p>`;
  return (
    `<ul>` +
    [...s.msgs]
      .sort((a, b) => a.due - b.due || a.id - b.id)
      .map(
        (m) =>
          `<li><span class="rt-tag ${msgClass(m)}${isReply(m) ? " reply" : ""}"></span><span class="rt-msg">${name(m.from)} → ${name(m.to)} ${esc(kindLabel(m))}</span>` +
          `<button type="button" data-msg="${m.id}" data-act="deliver" disabled>Deliver</button><button type="button" data-msg="${m.id}" data-act="drop" disabled>Lose</button></li>`,
      )
      .join("") +
    `</ul>`
  );
}

export function serverButtons(s: Sim, selected: number): string {
  const v = s.servers[selected];
  return (
    `<span class="rt-pick" role="group" aria-label="Server">${IDS.map(
      (id) => `<button type="button" data-pick="${id}" aria-pressed="${id === selected}" disabled>${name(id)}</button>`,
    ).join("")}</span>` +
    `<span class="rt-acts"><button type="button" data-act="${v.alive ? "crash" : "restart"}" disabled>${v.alive ? "Crash" : "Restart"}</button>` +
    `<button type="button" data-act="${v.isolated ? "heal" : "isolate"}" disabled>${v.isolated ? "Heal" : "Partition"}</button>` +
    `<button type="button" data-act="timeout"${!v.alive || v.role === "leader" ? " data-locked" : ""} disabled>Time out</button></span>`
  );
}

export const clock = (s: Sim): string => `t = ${s.now} ms`;

const CAPTION: Record<PresetKey, string> = {
  election:
    "Step advances to the next event: a message arrives or a timer fires. Election timeouts are drawn from 150 to 300 ms, heartbeats go out every 50 ms, and each message takes 10 to 20 ms. Pick a server to crash, partition or time out; Client request sends a command to the current leader.",
  figure8:
    "Next walks through Figure 8 of the Raft paper. The box switches the leader to the unsafe rule that commits an entry from an earlier term as soon as a majority stores it.",
  partition:
    "A follower is partitioned from the start. Play, watch its term, then select it and press Heal. Repeat with Pre-Vote on.",
};

export function render(props: Props): string {
  const key = startPreset(props.preset);
  const s = key === "figure8" ? figure8Start(false) : freeStart(key, false);
  const selected = key === "partition" ? s.servers.findIndex((v) => v.isolated) : 0;
  const free = key !== "figure8";
  return [
    `<figure class="rt" data-preset="${key}">`,
    key === "figure8"
      ? `<form class="rt-opts"><label><input type="checkbox" name="unsafe" disabled> Leader commits entries from earlier terms by counting replicas (unsafe)</label></form>`
      : key === "partition"
        ? `<form class="rt-opts"><label><input type="checkbox" name="prevote" disabled> Pre-Vote</label></form>`
        : "",
    `<div class="rt-bar">`,
    free
      ? `<button type="button" name="next" class="rt-primary" disabled>Step</button><button type="button" name="play" disabled>Play</button>`
      : `<button type="button" name="next" class="rt-primary" disabled>Next</button>`,
    `<button type="button" name="back" disabled>Back</button><button type="button" name="reset" disabled>Reset</button>`,
    `<span class="rt-clock" data-part="clock">${free ? clock(s) : `step 0 of ${figure8Script.length}`}</span></div>`,
    `<p class="rt-headline" data-part="headline" aria-live="polite">${esc(s.last)}</p>`,
    `<div class="rt-plot" data-part="ring">${ring(s, free ? selected : null)}</div>`,
    `<div class="rt-legend"><span><i class="k-vote"></i>RequestVote</span><span><i class="k-pre"></i>PreVote</span><span><i class="k-app"></i>AppendEntries</span><span><i class="k-app reply"></i>reply (hollow)</span></div>`,
    `<div class="rt-plot" data-part="logs">${logGrid(s)}</div>`,
    `<p class="rt-key">Cells show command and term, colored by term; solid cells are committed on that server (c = commitIndex).</p>`,
    free ? `<div class="rt-servers" data-part="servers">${serverButtons(s, selected)}</div>` : "",
    free ? `<div class="rt-client"><button type="button" name="client" disabled>Client request</button></div>` : "",
    `<div class="rt-safety" data-part="safety">${safety(s)}</div>`,
    `<div class="rt-violations" data-part="violations">${violations(s)}</div>`,
    free ? `<details class="rt-more"><summary>Messages in flight</summary><div class="rt-flight" data-part="flight">${flight(s)}</div></details>` : "",
    `<figcaption>Simulation. ${esc(CAPTION[key])} The protocol runs in the browser from the model in the figure's source, which the site's tests check against the four safety properties on thousands of random schedules with crashes, partitions and lost or reordered messages.</figcaption>`,
    `</figure>`,
  ].join("");
}
