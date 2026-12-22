// Markup for the descriptor-table lab: one SVG pointer diagram (descriptor
// tables, open file descriptions, files) whose call buttons sit on the
// process boxes. The build renders the opening state twice, laid out for the
// page and for a phone, with every button inert; the client redraws both from
// these functions after each call.

import { esc } from "../../shared/format";
import { FILES, TERMINAL, apply, descOf, holders, opening, type Call, type Out, type State } from "./model";

export interface Ui {
  /** Selected slot in each process. */
  sel: Record<number, number>;
  /** The process whose slot calls are shown. */
  active: number;
  /** The description the last call touched, drawn in the accent. */
  touched: number | null;
  message: string;
}

export const MAX_PROCS = 3;
export const WRITE_BYTES = 6;

export function initialUi(): Ui {
  return {
    sel: { 1: 3 },
    active: 1,
    touched: 1,
    message: 'P1 called open("a.txt"), which returned 3: slots 0, 1 and 2 already point at the terminal, and open takes the lowest free slot. The call made a new open file description, #1, at offset 0.',
  };
}

// ---- Calls, with the sentence that explains each result.

const who = (s: State, id: number) =>
  holders(s, id)
    .map((h) => `P${h.pid} fd ${h.fd}`)
    .join(", ");

const callText = (c: Call): string => {
  switch (c.op) {
    case "open": return `open("${c.path}")`;
    case "dup": return `dup(${c.fd})`;
    case "close": return `close(${c.fd})`;
    case "write": return `write(${c.fd}, ${c.n} bytes)`;
    case "lseek": return `lseek(${c.fd}, ${c.off}, SEEK_SET)`;
    case "fork": return "fork()";
    case "exit": return "exit()";
  }
};

export function act(s: State, ui: Ui, pid: number, call: Call): { state: State; ui: Ui } {
  const before = s;
  const res = apply(s, pid, call);
  const next = res.state;
  const out: Out = res.out;
  const sel = { ...ui.sel };
  let message = `P${pid} called ${callText(call)}`;
  let touched: number | null = res.desc ?? null;
  if (out === "EBADF" || out === "EMFILE") {
    message += `, which failed with ${out}: ${out === "EBADF" ? "the slot is empty." : `all ${s.limit} slots are in use.`}`;
    return { state: before, ui: { ...ui, active: pid, message } };
  }
  switch (call.op) {
    case "open":
      message += `, which returned ${out}, the lowest free slot. The call made a new open file description, #${res.desc}, at offset 0; no other slot points at it.`;
      sel[pid] = out as number;
      break;
    case "dup": {
      const d = descOf(next, res.desc!);
      message += `, which returned ${out}, the lowest free slot. Slot ${out} points at the same description (#${d.id}) as slot ${call.fd}, so its reference count is now ${d.ref} and the two descriptors share one offset.`;
      sel[pid] = out as number;
      break;
    }
    case "close": {
      const alive = next.descs.some((d) => d.id === res.desc);
      message += alive
        ? `. Slot ${call.fd} is free again; description #${res.desc} still has ${descOf(next, res.desc!).ref} reference${descOf(next, res.desc!).ref > 1 ? "s" : ""} (${who(next, res.desc!)}) and stays.`
        : `. Slot ${call.fd} is free again, and description #${res.desc} had no other reference, so the kernel freed it.`;
      if (!alive) touched = null;
      break;
    }
    case "write": {
      const d = descOf(next, res.desc!);
      const hs = holders(next, d.id);
      message +=
        d.path === TERMINAL
          ? `, which returned ${out}. The terminal has no offset to move.`
          : `, which returned ${out}. Description #${d.id}'s offset moved to ${d.off}, and ${d.path} is ${next.sizes[d.path]} bytes. ${hs.length > 1 ? `Every descriptor that points at #${d.id} (${who(next, d.id)}) sees the new offset.` : `Only P${pid} fd ${call.fd} points at #${d.id}.`}`;
      break;
    }
    case "lseek": {
      const d = descOf(next, res.desc!);
      message += `, which returned ${out}. Description #${d.id}'s offset is ${d.off} for ${who(next, d.id)}.`;
      break;
    }
    case "fork": {
      const child = next.procs[next.procs.length - 1];
      message += `. The child, P${child.id}, starts with a copy of P${pid}'s descriptor table: each slot points at the same description as in P${pid}, and each of those descriptions gained one reference per slot.`;
      sel[child.id] = sel[pid] ?? 3;
      break;
    }
    case "exit":
      message += `. The kernel closed P${pid}'s descriptors; descriptions that no other process holds were freed.`;
      touched = null;
      break;
  }
  const active = call.op === "fork" ? next.procs[next.procs.length - 1].id : call.op === "exit" ? next.procs[0].id : pid;
  return { state: next, ui: { sel, active, touched, message } };
}

// ---- The diagram.

export interface Geometry {
  W: number;
  col: [number, number, number];
  wid: [number, number, number];
  /** Calls per row of chips in a process box. */
  perRow: number;
  heads: [string, string, string];
}

export const WIDE: Geometry = { W: 640, col: [0, 312, 522], wid: [274, 166, 118], perRow: 4, heads: ["descriptor tables", "open file descriptions", "files"] };
export const NARROW: Geometry = { W: 380, col: [0, 186, 302], wid: [160, 100, 78], perRow: 2, heads: ["descriptors", "descriptions", "files"] };

const CH = 7.3; // width of a 12-unit monospace character
const ROW = 22;

interface Chip {
  key: string;
  label: string;
  enabled: boolean;
  desc: string;
}

const chipW = (label: string) => label.length * CH + 14;

function chips(list: Chip[], x: number, y: number, width: number, perRow: number, live: boolean, cls = ""): { svg: string; h: number } {
  const parts: string[] = [];
  let cx = x;
  let cy = y;
  let inRow = 0;
  for (const c of list) {
    const w = chipW(c.label);
    if (inRow >= perRow || (inRow > 0 && cx + w > x + width)) {
      cx = x;
      cy += 26;
      inRow = 0;
    }
    const on = live && c.enabled;
    parts.push(
      `<g class="fdl-chip${cls}${c.enabled ? "" : " fdl-off"}" data-key="${esc(c.key)}" role="button" tabindex="${on ? 0 : -1}" aria-disabled="${!on}" aria-label="${esc(c.desc)}">`,
      `<rect x="${cx}" y="${cy}" width="${w}" height="21" rx="4"/>`,
      `<text x="${cx + w / 2}" y="${cy + 14.5}" text-anchor="middle">${esc(c.label)}</text></g>`,
    );
    cx += w + 6;
    inRow++;
  }
  return { svg: parts.join(""), h: cy - y + 21 };
}

const arrow = (x1: number, y1: number, x2: number, y2: number, cls: string) => {
  const mx = (x1 + x2) / 2;
  return `<path class="fdl-arrow${cls}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 6},${y2}"/><path class="fdl-head${cls}" d="M${x2},${y2} l-7,-4 v8 z"/>`;
};

export function svg(s: State, ui: Ui, g: Geometry, live: boolean): string {
  const parts: string[] = [];
  const top = 22;
  const slotY = new Map<string, number>();
  const [c1, c2, c3] = g.col;
  const [w1, w2, w3] = g.wid;
  parts.push(
    `<text class="fdl-colhead" x="${c1}" y="13">${g.heads[0]}</text>`,
    `<text class="fdl-colhead" x="${c2}" y="13">${g.heads[1]}</text>`,
    `<text class="fdl-colhead" x="${c3}" y="13">${g.heads[2]}</text>`,
  );
  let y = top;
  for (const p of s.procs) {
    const y0 = y;
    const box: string[] = [];
    const used = p.fds.reduce((m, d, i) => (d != null ? i : m), -1);
    const shown = Math.min(s.limit, Math.max(4, used + 2));
    const head = chips(
      [
        ...FILES.map((f) => ({ key: `${p.id}:open:${f}`, label: `open ${f}`, enabled: true, desc: `P${p.id}: open ${f}` })),
        { key: `${p.id}:fork`, label: "fork", enabled: s.procs.length < MAX_PROCS, desc: `P${p.id}: fork` },
        ...(p.id === 1 ? [] : [{ key: `${p.id}:exit`, label: "exit", enabled: true, desc: `P${p.id}: exit` }]),
      ],
      c1 + 36,
      y + 6,
      w1 - 42,
      g.perRow,
      live,
    );
    box.push(`<text class="fdl-pname" x="${c1 + 8}" y="${y + 21}">P${p.id}</text>`, head.svg);
    y += 6 + head.h + 8;
    const sel = ui.sel[p.id] ?? 3;
    for (let fd = 0; fd < shown; fd++) {
      const id = p.fds[fd];
      const isSel = fd === sel;
      const cy = y + ROW / 2;
      if (id != null) slotY.set(`${p.id}:${fd}`, cy);
      const label = id == null ? "free" : "";
      box.push(
        `<g class="fdl-slot${isSel ? " fdl-sel" : ""}${id == null ? " fdl-free" : ""}" data-key="${p.id}:slot:${fd}" role="button" tabindex="${live && isSel ? 0 : -1}" aria-pressed="${isSel}" aria-label="P${p.id} descriptor ${fd}${id == null ? ", free" : `, open file description #${id}`}">`,
        `<rect x="${c1 + 8}" y="${y}" width="${w1 - 16}" height="${ROW}"/>`,
        `<text class="fdl-fd" x="${c1 + 16}" y="${y + 15}">${fd}</text>`,
        label ? `<text class="fdl-freetxt" x="${c1 + 40}" y="${y + 15}">${label}</text>` : `<circle class="fdl-dot" cx="${c1 + w1 - 14}" cy="${cy}" r="3"/>`,
        `</g>`,
      );
      y += ROW;
    }
    if (ui.active === p.id) {
      const fd = sel;
      const id = p.fds[fd];
      const ok = id != null;
      const term = ok && descOf(s, id!).path === TERMINAL;
      const calls = chips(
        [
          { key: `${p.id}:dup`, label: `dup(${fd})`, enabled: ok, desc: `P${p.id}: dup descriptor ${fd}` },
          { key: `${p.id}:close`, label: `close(${fd})`, enabled: ok, desc: `P${p.id}: close descriptor ${fd}` },
          { key: `${p.id}:write`, label: `write(${fd}, ${WRITE_BYTES})`, enabled: ok && !term, desc: `P${p.id}: write ${WRITE_BYTES} bytes to descriptor ${fd}` },
          { key: `${p.id}:lseek`, label: `lseek(${fd}, 0)`, enabled: ok && !term, desc: `P${p.id}: seek descriptor ${fd} to offset 0` },
        ],
        c1 + 8,
        y + 6,
        w1 - 16,
        2,
        live,
        " fdl-call",
      );
      box.push(calls.svg);
      y += 6 + calls.h;
    }
    y += 8;
    parts.push(`<rect class="fdl-proc${ui.active === p.id ? " fdl-active" : ""}" x="${c1}" y="${y0}" width="${w1}" height="${y - y0}" rx="6"/>`, ...box);
    y += 12;
  }
  const leftH = y;

  // Open file descriptions, then files.
  let dy = top;
  const descY = new Map<number, number>();
  const DH = 40;
  for (const d of s.descs) {
    const cy = dy + DH / 2;
    descY.set(d.id, cy);
    const t = d.id === ui.touched ? " fdl-touched" : "";
    parts.push(
      `<g class="fdl-desc${t}"><rect x="${c2}" y="${dy}" width="${w2}" height="${DH}" rx="5"/>`,
      `<text class="fdl-dname" x="${c2 + 8}" y="${dy + 16}">#${d.id} <tspan class="fdl-dmeta">ref ${d.ref}</tspan></text>`,
      d.path === TERMINAL ? "</g>" : `<text class="fdl-dmeta" x="${c2 + 8}" y="${dy + 32}">offset ${d.off}</text></g>`,
    );
    dy += DH + 10;
  }
  let fy = top;
  const fileY = new Map<string, number>();
  for (const f of [TERMINAL, ...FILES]) {
    const cy = fy + DH / 2;
    fileY.set(f, cy);
    parts.push(
      `<g class="fdl-file"><rect x="${c3}" y="${fy}" width="${w3}" height="${DH}" rx="5"/>`,
      `<text class="fdl-fname" x="${c3 + 8}" y="${fy + 16}">${f}</text>`,
      f === TERMINAL ? "" : `<text class="fdl-dmeta" x="${c3 + 8}" y="${fy + 32}">${s.sizes[f]} bytes</text>`,
      `</g>`,
    );
    fy += DH + 10;
  }
  const arrows: string[] = [];
  for (const p of s.procs)
    p.fds.forEach((id, fd) => {
      if (id == null) return;
      const t = id === ui.touched ? " fdl-touched" : "";
      arrows.push(arrow(c1 + w1 - 14, slotY.get(`${p.id}:${fd}`)!, c2, descY.get(id)!, t));
    });
  for (const d of s.descs) arrows.push(arrow(c2 + w2, descY.get(d.id)!, c3, fileY.get(d.path)!, d.id === ui.touched ? " fdl-touched" : ""));
  const h = Math.max(leftH, dy, fy) + 4;
  const label = `Descriptor tables of ${s.procs.map((p) => `P${p.id}`).join(", ")}, ${s.descs.length} open file descriptions and 3 files.`;
  return `<svg class="fdl-svg" viewBox="-2 0 ${g.W + 4} ${h}" role="group" aria-label="${esc(label)}">${parts.join("")}<g class="fdl-arrows" aria-hidden="true">${arrows.join("")}</g></svg>`;
}

export function diagrams(s: State, ui: Ui, live: boolean): string {
  return `<div class="fdl-wide">${svg(s, ui, WIDE, live)}</div><div class="fdl-narrow">${svg(s, ui, NARROW, live)}</div>`;
}

const CAPTION =
  "A simulation of UNIX descriptor semantics, checked against real processes on Linux. Each process starts with descriptors 0 to 2 on the terminal, and the tables have 8 slots, as xv6 has 16. Pick a slot in a process to call dup, close, write or lseek on it; open, fork and exit sit on the process. Each write is 6 bytes. #n names an open file description and ref is its reference count.";

export function render(): string {
  const s = opening();
  const ui = initialUi();
  return [
    `<figure class="fd-table-lab">`,
    `<div class="fdl-diagram" data-part="diagram">${diagrams(s, ui, false)}</div>`,
    `<p class="fdl-msg" data-part="msg" aria-live="polite">${esc(ui.message)}</p>`,
    `<div class="fdl-foot"><button type="button" name="reset" disabled>Start over</button></div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
