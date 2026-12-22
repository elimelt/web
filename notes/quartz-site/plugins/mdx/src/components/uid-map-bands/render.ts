// Markup for the uid_map figure. The build renders the preset's map lines,
// the bands between the two ID axes and the file table, all computed by the
// model the browser runs, with the controls disabled. The client redraws the
// bands, the status line and the table from these functions on every edit,
// and redraws the editor rows only when a line is added or removed, so the
// field being typed in keeps its focus.

import { esc } from "../../shared/format";
import {
  access,
  created,
  CREATOR,
  FILES,
  OVERFLOW,
  presets,
  subject,
  U32,
  up,
  validate,
  type Line,
  type Problem,
  type RawLine,
  type Verdict,
  type Writer,
} from "./model";

export const MAX_LINES = 6;

export interface State {
  preset: string;
  writer: Writer;
  lines: RawLine[];
  /** The file row the reader is pointing at, or null. */
  selected: number | null;
}

export function initialState(preset: string): State {
  const key = preset in presets ? preset : "rootless";
  const p = presets[key];
  return { preset: key, writer: p.writer, lines: p.lines.map((l) => [...l] as RawLine), selected: null };
}

export interface Analysis {
  verdict: Verdict;
  /** The installed map: the lines on success, empty after a failed write. */
  map: Line[];
  /** Every line that parsed, drawn whether or not the write succeeds. */
  drawn: { line: Line; index: number }[];
  /** Lines named by the error. */
  bad: Set<number>;
}

export function analyze(s: State): Analysis {
  const verdict = validate(s.lines, s.writer);
  const parsed = verdict.ok ? verdict.map : verdict.parsed;
  const drawn: Analysis["drawn"] = [];
  parsed.forEach((line, index) => {
    if (line && line.count > 0 && line.inside + line.count <= U32 && line.outside + line.count <= U32) drawn.push({ line, index });
  });
  const bad = new Set<number>();
  if (!verdict.ok) {
    const p = verdict.problem;
    if ("line" in p) bad.add(p.line);
    if (p.kind === "overlap") bad.add(p.with);
    if (p.kind === "unprivileged") s.lines.forEach((_, i) => bad.add(i));
  }
  return { verdict, map: verdict.ok ? verdict.map : [], drawn, bad };
}

// ---- The two axes.

export const W = 320;
export const H = 380;
const XL = 92;
const XR = 228;
const TOP = 26;
const BOTTOM = H - 12;

/**
 * A compressed scale through sorted breakpoints: the gap between neighbours
 * is drawn 10 + 9 log10(difference) units long, then the whole axis is
 * stretched to the available height. Monotone, so bands never cross over.
 */
export function axisScale(values: number[], top = TOP, bottom = BOTTOM) {
  const pts = [...new Set(values)].sort((a, b) => a - b);
  const seg = pts.slice(1).map((v, i) => 10 + 9 * Math.log10(v - pts[i]));
  const total = seg.reduce((a, b) => a + b, 0) || 1;
  const k = (bottom - top) / total;
  const ys = [top];
  for (const g of seg) ys.push(ys[ys.length - 1] + g * k);
  const y = (v: number): number => {
    if (pts.length === 1) return (top + bottom) / 2;
    if (v <= pts[0]) return top;
    for (let i = 1; i < pts.length; i++) {
      if (v <= pts[i]) {
        const f = Math.log10(1 + v - pts[i - 1]) / Math.log10(1 + pts[i] - pts[i - 1]);
        return ys[i - 1] + f * (ys[i] - ys[i - 1]);
      }
    }
    return bottom;
  };
  return { pts, y };
}

const COLORS = ["blue", "orange", "green", "purple", "blue", "orange"];
export const colorOf = (i: number) => COLORS[i % COLORS.length];

function labels(pts: number[], y: (v: number) => number, x: number, anchor: "start" | "end", special: Set<number>): string {
  const out: string[] = [];
  let lastY = -Infinity;
  const tickX2 = anchor === "end" ? x - 5 : x + 5;
  for (const v of pts) {
    const yy = y(v);
    out.push(`<line class="umb-tick" x1="${x}" x2="${tickX2}" y1="${yy}" y2="${yy}"/>`);
    if (yy - lastY >= 13.5 || special.has(v)) {
      const tx = anchor === "end" ? x - 8 : x + 8;
      const cls = special.has(v) ? "umb-label umb-overflow" : "umb-label";
      out.push(`<text class="${cls}" x="${tx}" y="${yy + 4}" text-anchor="${anchor}">${v}</text>`);
      lastY = yy;
    }
  }
  return out.join("");
}

export function svg(s: State, a: Analysis = analyze(s)): string {
  const inVals = [0, OVERFLOW];
  const outVals = [0, CREATOR];
  for (const { line } of a.drawn) {
    inVals.push(line.inside, line.inside + line.count - 1);
    outVals.push(line.outside, line.outside + line.count - 1);
  }
  const acc = FILES.map((f) => access(a.map, f));
  FILES.forEach((f, i) => {
    outVals.push(f.owner);
    if (acc[i].mapped) inVals.push(acc[i].inside);
  });
  const L = axisScale(inVals);
  const R = axisScale(outVals);
  const parts: string[] = [];
  parts.push(
    `<text class="umb-head" x="${XL}" y="12" text-anchor="middle">inside</text>`,
    `<text class="umb-head" x="${XR}" y="12" text-anchor="middle">host (kuid)</text>`,
  );
  // Bands, behind everything else.
  for (const { line, index } of a.drawn) {
    // A band covers its first to its last ID, at least 3 units thick.
    let y1 = L.y(line.inside);
    let y2 = L.y(line.inside + line.count - 1);
    let z1 = R.y(line.outside);
    let z2 = R.y(line.outside + line.count - 1);
    if (y2 - y1 < 3) [y1, y2] = [(y1 + y2) / 2 - 1.5, (y1 + y2) / 2 + 1.5];
    if (z2 - z1 < 3) [z1, z2] = [(z1 + z2) / 2 - 1.5, (z1 + z2) / 2 + 1.5];
    const cls = `umb-band umb-c-${colorOf(index)}${a.bad.has(index) ? " umb-bad" : ""}${a.verdict.ok ? "" : " umb-rejected"}`;
    parts.push(
      `<path class="${cls}" d="M${XL},${y1} C${(XL + XR) / 2},${y1} ${(XL + XR) / 2},${z1} ${XR},${z1} L${XR},${z2} C${(XL + XR) / 2},${z2} ${(XL + XR) / 2},${y2} ${XL},${y2} Z"><title>Line ${index + 1}: inside ${line.inside} to ${line.inside + line.count - 1}, host ${line.outside} to ${line.outside + line.count - 1}</title></path>`,
    );
  }
  parts.push(
    `<line class="umb-axis" x1="${XL}" x2="${XL}" y1="${TOP}" y2="${BOTTOM}"/>`,
    `<line class="umb-axis" x1="${XR}" x2="${XR}" y1="${TOP}" y2="${BOTTOM}"/>`,
  );
  // Each file's owner: through its band when mapped, to the overflow ID when not.
  const yOver = L.y(OVERFLOW);
  FILES.forEach((f, i) => {
    const z = R.y(f.owner);
    const sel = s.selected === i ? " umb-sel" : "";
    if (acc[i].mapped) {
      const y = L.y(acc[i].inside);
      parts.push(
        `<path class="umb-own${sel}" d="M${XR},${z} C${(XL + XR) / 2},${z} ${(XL + XR) / 2},${y} ${XL},${y}"/>`,
        `<circle class="umb-dot${sel}" cx="${XL}" cy="${y}" r="3"/>`,
      );
    } else {
      parts.push(`<path class="umb-own umb-unmapped${sel}" d="M${XR},${z} C${(XL + XR) / 2},${z} ${(XL + XR) / 2},${yOver} ${XL},${yOver}"/>`);
    }
    parts.push(`<circle class="umb-dot${sel}" cx="${XR}" cy="${z}" r="3"/>`);
  });
  parts.push(labels(L.pts, L.y, XL, "end", new Set([OVERFLOW])), labels(R.pts, R.y, XR, "start", new Set()));
  const what = `Inside IDs on the left and host kuids on the right, each map line drawn as a band between its two ranges, ${a.verdict.ok ? "as installed" : "not installed because the write fails"}. Lines from the right axis are the files' owners.`;
  return `<svg class="umb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(what)}">${parts.join("")}</svg>`;
}

// ---- The status line.

const SIDE = { inside: "inside", outside: "on the host" };

function why(p: Problem): string {
  switch (p.kind) {
    case "parse":
      return `line ${p.line + 1} is not three decimal numbers.`;
    case "start":
      return `line ${p.line + 1} starts at 4294967295, (u32)−1, which is not an ID.`;
    case "zero":
      return `line ${p.line + 1} has length 0.`;
    case "wrap":
      return `line ${p.line + 1} runs past 4294967294 ${SIDE[p.side]}.`;
    case "overlap":
      return `line ${p.line + 1} overlaps line ${p.with + 1} ${SIDE[p.side]}, and translation must be one-to-one both ways.`;
    case "toomany":
      return `more than 340 lines.`;
    case "empty":
      return `the map has no lines.`;
    case "unprivileged":
      return p.reason === "lines"
        ? `without CAP_SETUID in the parent namespace, a writer may write only one line.`
        : p.reason === "count"
          ? `without CAP_SETUID in the parent namespace, a writer may map only one ID.`
          : `without CAP_SETUID in the parent namespace, a writer may map only its own uid, ${CREATOR}.`;
  }
}

export function status(s: State, a: Analysis = analyze(s)): string {
  const v = a.verdict;
  const subj = subject(a.map);
  const who = subj.root
    ? `Inside: uid 0 is kuid ${subj.kuid}, with every capability in the namespace.`
    : `Inside: no uid 0; the creator, kuid ${CREATOR}, shown as ${subj.inside}, keeps its capabilities in the namespace.`;
  if (v.ok) {
    const n = v.map.length;
    return `<p class="umb-verdict" data-ok="true"><b>write(uid_map) succeeds</b>, ${n} line${n === 1 ? "" : "s"} installed. ${who}</p>`;
  }
  return `<p class="umb-verdict" data-ok="false"><b>write(uid_map) fails with ${v.errno}</b>: ${esc(why(v.problem))} The map stays empty. ${who}</p>`;
}

// ---- The file table.

const octal = (m: number) => m.toString(8).padStart(4, "0");

export function table(s: State, a: Analysis = analyze(s)): string {
  const rows = FILES.map((f, i) => {
    const r = access(a.map, f);
    const sel = s.selected === i ? ' aria-current="true"' : "";
    const write = r.write === "ok" ? `ok <small>${r.writeBy === "CAP_DAC_OVERRIDE" ? "cap" : "mode"}</small>` : r.write;
    const chown = r.chown === "ok" ? `ok <small>→ ${r.outsideAfter}</small>` : r.chown;
    return (
      `<tr data-row="${i}" tabindex="0"${sel}>` +
      `<th scope="row"><code>${esc(f.name).replace(/(?<=.)\//g, "/<wbr>")}</code> <small>${octal(f.mode)}</small></th>` +
      `<td>${f.owner}</td>` +
      `<td${r.mapped ? "" : ' class="umb-ov"'}>${r.inside}</td>` +
      `<td data-res="${r.write}">${write}</td>` +
      `<td data-res="${r.chown}">${chown}</td></tr>`
    );
  });
  const n = created(a.map);
  rows.push(
    `<tr class="umb-new"><th scope="row">new file</th><td>${n.outside}</td><td${up(a.map, n.outside) === null ? ' class="umb-ov"' : ""}>${n.inside}</td><td>–</td><td>–</td></tr>`,
  );
  return (
    `<table class="umb-table"><colgroup><col class="umb-w-name"><col class="umb-w-host"><col class="umb-w-in"><col class="umb-w-wr"><col class="umb-w-ch"></colgroup><thead><tr><th scope="col">File, mode</th><th scope="col">Host</th><th scope="col">Inside</th><th scope="col">Write</th><th scope="col">chown 0</th></tr></thead>` +
    `<tbody>${rows.join("")}</tbody></table>`
  );
}

// ---- The map editor.

export function editorRows(s: State, a: Analysis = analyze(s), disabled = true): string {
  const d = disabled ? " disabled" : "";
  const fields = ["inside start", "host start", "length"];
  return s.lines
    .map((l, i) => {
      const inputs = l
        .map(
          (v, j) =>
            `<input type="text" inputmode="numeric" spellcheck="false" autocomplete="off" name="f${i}-${j}" value="${esc(v)}" aria-label="Line ${i + 1} ${fields[j]}"${d}>`,
        )
        .join("");
      return `<div class="umb-line umb-c-${colorOf(i)}" data-line="${i}"${a.bad.has(i) ? ' data-bad="true"' : ""}><span class="umb-swatch" aria-hidden="true"></span>${inputs}<button type="button" name="remove" value="${i}" aria-label="Remove line ${i + 1}"${d}>×</button></div>`;
    })
    .join("");
}

// ---- The whole figure.

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

const CAPTION =
  "A simulation of the kernel's checks, in the order map_write in kernel/user_namespace.c applies them, and of the permission checks for the files listed, checked against 107 maps written on Linux 6.18. Edit the map lines or the writer; root stands for any writer with CAP_SETUID on the host, such as newuidmap after its /etc/subuid check. gid_map is written with the same lines, and each file's group equals its owner. Write is open(O_WRONLY), allowed by the mode bits or by CAP_DAC_OVERRIDE; chown 0 is chown(path, 0, −1), and → gives the owner the host then sees. Both axes are compressed: the spacing between labelled IDs grows with the logarithm of their difference, and a band runs from the first to the last ID of its line.";

export function render(props: Props = {}): string {
  const s = initialState(typeof props.preset === "string" ? props.preset : "rootless");
  const a = analyze(s);
  const options = Object.entries(presets)
    .map(([k, p]) => `<option value="${k}"${k === s.preset ? " selected" : ""}>${esc(p.label)}</option>`)
    .join("");
  const writer = `<option value="self"${s.writer === "self" ? " selected" : ""}>the creator, uid ${CREATOR}</option><option value="root"${s.writer === "root" ? " selected" : ""}>root (CAP_SETUID)</option>`;
  const caption = typeof props.caption === "string" ? props.caption : CAPTION;
  return [
    `<figure class="uid-map-bands" data-preset="${s.preset}">`,
    `<div class="umb-top">`,
    `<div class="umb-editor"><div class="umb-file"><code>/proc/PID/uid_map</code><span class="umb-cols" aria-hidden="true"><span>inside</span><span>host</span><span>length</span></span></div>`,
    `<div class="umb-lines" data-part="lines">${editorRows(s, a)}</div>`,
    `<div class="umb-edit"><button type="button" name="add" disabled>Add line</button><label class="umb-field">Load <select name="preset" disabled>${options}</select></label></div></div>`,
    `<div class="umb-side"><label class="umb-field umb-writer">Written by <select name="writer" disabled>${writer}</select></label></div>`,
    `</div>`,
    `<div class="umb-status" data-part="status" aria-live="polite">${status(s, a)}</div>`,
    `<div class="umb-body"><div class="umb-plot" data-part="svg">${svg(s, a)}</div>`,
    `<div class="umb-files" data-part="table">${table(s, a)}</div></div>`,
    `<figcaption>${esc(caption)}</figcaption>`,
    `</figure>`,
  ].join("");
}
