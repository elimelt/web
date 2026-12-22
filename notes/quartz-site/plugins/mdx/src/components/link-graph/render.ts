// Markup for the link graph. The build renders the starting namespace,
// computed by the same model the browser runs, in both layouts (page and
// phone) with the prompt disabled; the client reruns the model on every
// command and redraws the graph and the transcript from these functions.

import { esc } from "../../shared/format";
import { FS, initialFS, type Inode } from "./model";

export interface Line {
  cmd: string;
  out: string;
  ok: boolean;
}

export interface State {
  fs: FS;
  lines: Line[];
  /** Inodes freed by the last command, as they were just before. */
  freed: Inode[];
}

export const SETUP = ["echo hello > notes.txt", "echo draft > /mnt/report.txt"];

export function initialState(): State {
  const fs = initialFS();
  return { fs, lines: SETUP.map((cmd) => ({ cmd, out: "", ok: true })), freed: [] };
}

export function runCommand(s: State, cmd: string): void {
  const before = new Map([...s.fs.inodes].map(([k, n]) => [k, { ...n, entries: new Map(n.entries) }]));
  const res = s.fs.run(cmd);
  s.freed = res.freed.map((k) => before.get(k)!).filter(Boolean);
  let out = res.out;
  if (res.ok && res.freed.length) out = `${out ? `${out}\n` : ""}(inode ${res.freed.map((k) => where(before.get(k)!)).join(", ")} freed)`;
  s.lines.push({ cmd, out, ok: res.ok });
  if (s.lines.length > 40) s.lines.splice(0, s.lines.length - 40);
}

const label = (n: Inode) => `${n.ino}`;
const where = (n: Inode) => `#${n.ino}${n.vol === 1 ? " on /mnt" : ""}`;

// ---- Geometry for the two layouts.

interface Layout {
  w: number;
  namesRight: number;
  ino: number;
  links: number;
  opens: number;
  data: number;
  dataChars: number;
  indent: number;
}

const WIDE: Layout = { w: 640, namesRight: 196, ino: 290, links: 340, opens: 386, data: 432, dataChars: 25, indent: 16 };
const NARROW: Layout = { w: 340, namesRight: 112, ino: 150, links: 186, opens: 216, data: 244, dataChars: 12, indent: 9 };

const ROW = 26;
const TOP = 36;

const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function contents(fs: FS, n: Inode): { text: string; bad: boolean } {
  if (n.kind === "dir") return { text: `dir, ${n.entries.size} ${n.entries.size === 1 ? "entry" : "entries"}`, bad: false };
  if (n.kind === "file") return { text: JSON.stringify(n.data.replace(/\n$/, "")), bad: false };
  const to = fs.symlinkResolves(n.key);
  return { text: `→ ${n.target}${to ? ` (${where(fs.n(to))})` : " (dangling)"}`, bad: !to };
}

export function graphSvg(s: State, L: Layout, cls: string): string {
  const fs = s.fs;
  const parts: string[] = [];
  const names = fs.names();
  // Left column: the root, then every name, then the descriptors.
  const nameRows: Array<{ y: number; key: string; text: string; depth: number; vol: number; dangling: boolean; sym: boolean }> = [];
  nameRows.push({ y: TOP, key: fs.root, text: "/", depth: 0, vol: 0, dangling: false, sym: false });
  for (const e of names) {
    const node = fs.n(e.key);
    const mount = e.raw !== e.key;
    const sym = node.kind === "symlink";
    const text = `${e.name}${node.kind === "dir" ? "/" : ""}${mount ? " (mount)" : ""}`;
    nameRows.push({ y: TOP + nameRows.length * ROW, key: e.key, text, depth: e.depth + 1, vol: fs.n(e.dir).vol, dangling: sym && !fs.symlinkResolves(e.key), sym });
  }
  const fdTop = TOP + nameRows.length * ROW + 6;
  const fdRows = [...fs.fds.entries()].sort((a, b) => a[0] - b[0]).map(([fd, key], i) => ({ y: fdTop + 24 + i * ROW, fd, key }));

  // Right: the inode table by volume, then inodes just freed.
  // Each volume's inodes in the order their first name appears, so edges cross less.
  const firstSeen = new Map<string, number>();
  nameRows.forEach((r, i) => firstSeen.has(r.key) || firstSeen.set(r.key, i));
  fdRows.forEach((f, i) => firstSeen.has(f.key) || firstSeen.set(f.key, nameRows.length + i));
  const table = fs.table().sort((a, b) => a.vol - b.vol || (firstSeen.get(a.key) ?? 1e9) - (firstSeen.get(b.key) ?? 1e9) || a.ino - b.ino);
  const tRows: Array<{ y: number; node: Inode; freed: boolean } | { y: number; head: string }> = [];
  let ty = TOP;
  for (const vol of [0, 1]) {
    tRows.push({ y: ty, head: vol === 0 ? "volume 1 (/)" : "volume 2 (/mnt)" });
    ty += ROW - 4;
    for (const n of table.filter((x) => x.vol === vol)) {
      tRows.push({ y: ty, node: n, freed: false });
      ty += ROW;
    }
    for (const n of s.freed.filter((x) => x.vol === vol)) {
      tRows.push({ y: ty, node: n, freed: true });
      ty += ROW;
    }
    ty += 6;
  }
  const yOfInode = new Map<string, number>();
  for (const r of tRows) if ("node" in r && !r.freed) yOfInode.set(r.node.key, r.y);

  const h = Math.max(ty + 4, fdRows.length ? fdRows[fdRows.length - 1].y + 16 : 0, TOP + nameRows.length * ROW) + 4;

  // Headers.
  parts.push(
    `<text class="lg-head" x="4" y="14">names</text>`,
    `<text class="lg-head" x="${L.ino}" y="14">inode</text>`,
    `<text class="lg-head" x="${L.links}" y="14">links</text>`,
    `<text class="lg-head" x="${L.opens}" y="14">${L.w < 400 ? "open" : "opens"}</text>`,
    `<text class="lg-head" x="${L.data}" y="14">${L.w < 400 ? "data" : "contents"}</text>`,
  );

  // Edges: names (and descriptors) to inodes, drawn first.
  const edge = (y1: number, key: string, cls2: string) => {
    const y2 = yOfInode.get(key);
    if (y2 === undefined) return;
    const x1 = L.namesRight;
    const x2 = L.ino - 8;
    const mid = (x1 + x2) / 2;
    parts.push(`<path class="lg-edge ${cls2}" d="M${x1} ${y1 - 4} C ${mid} ${y1 - 4}, ${mid} ${y2 - 4}, ${x2} ${y2 - 4}"/>`);
  };
  for (const r of nameRows) {
    edge(r.y, r.key, r.vol === 1 ? "lg-v1" : "lg-v0");
    if (r.sym) {
      const to = fs.symlinkResolves(r.key);
      if (to) edge(r.y, to, "lg-follow");
    }
  }
  for (const f of fdRows) edge(f.y, f.key, "lg-fd-edge");

  // Names.
  for (const r of nameRows) {
    const x = 6 + r.depth * L.indent;
    parts.push(
      `<line class="lg-rule" x1="${x}" x2="${L.namesRight}" y1="${r.y + 6}" y2="${r.y + 6}"/>`,
      `<text class="lg-name${r.dangling ? " lg-bad" : ""}${r.sym ? " lg-sym" : ""}" x="${x}" y="${r.y}">${esc(trunc(r.text, Math.floor((L.namesRight - x) / 7.4)))}</text>`,
    );
  }
  if (fdRows.length) parts.push(`<text class="lg-head" x="4" y="${fdTop}">descriptors</text>`);
  for (const f of fdRows) parts.push(`<rect class="lg-fd" x="6" y="${f.y - 15}" width="54" height="20" rx="3"/><text class="lg-name" x="12" y="${f.y}">fd ${f.fd}</text>`);

  // Inode table.
  for (const r of tRows) {
    if ("head" in r) {
      parts.push(`<text class="lg-vol" x="${L.ino - 6}" y="${r.y}">${r.head}</text>`);
      continue;
    }
    const n = r.node;
    const c = contents(fs, n);
    const rowCls = r.freed ? "lg-row lg-freed" : `lg-row${c.bad ? " lg-bad" : ""}`;
    parts.push(
      `<g class="${rowCls}">`,
      `<rect class="lg-cell" x="${L.ino - 8}" y="${r.y - 16}" width="${L.w - L.ino + 6}" height="${ROW - 4}" rx="3"/>`,
      `<text x="${L.ino}" y="${r.y}">#${label(n)}</text>`,
      r.freed
        ? `<text x="${L.links}" y="${r.y}">freed: no links, not open</text>`
        : [
            `<text class="lg-num${n.nlink === 0 ? " lg-zero" : ""}" x="${L.links}" y="${r.y}">${n.nlink}</text>`,
            `<text class="lg-num${n.opens ? "" : " lg-dim"}" x="${L.opens}" y="${r.y}">${n.opens}</text>`,
            `<text class="lg-data" x="${L.data}" y="${r.y}">${esc(trunc(c.text, L.dataChars))}</text>`,
          ].join(""),
      `</g>`,
    );
  }
  const aria = `${names.length + 1} names on two volumes, ${table.length} inodes, ${fs.fds.size} open descriptors.`;
  return `<svg class="lg-svg ${cls}" viewBox="0 0 ${L.w} ${h}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

export const graphs = (s: State) => graphSvg(s, WIDE, "lg-wide") + graphSvg(s, NARROW, "lg-narrow");

export function transcript(s: State): string {
  return s.lines
    .slice(-6)
    .map((l) => `<div class="lg-line"><span class="lg-cmd">$ ${esc(l.cmd)}</span>${l.out ? `<span class="lg-out${l.ok ? "" : " lg-err"}">${esc(l.out)}</span>` : ""}</div>`)
    .join("");
}

/** A screen-reader summary of what the graph shows. */
export function describe(s: State): string {
  const fs = s.fs;
  const lines = fs.names().map((e) => {
    const n = fs.n(e.key);
    const extra = n.kind === "symlink" ? `, symlink to ${n.target}${fs.symlinkResolves(e.key) ? "" : " (dangling)"}` : "";
    return `${e.path} → inode ${where(n)} (links ${n.nlink}, opens ${n.opens}${extra})`;
  });
  return lines.join("; ");
}

const EXAMPLES = ["ln notes.txt shared.txt", "ln -s notes.txt link.txt", "open notes.txt", "rm notes.txt", "read 3", "ln /mnt/report.txt r"];

const CAPTION =
  "A model of the namespace, checked against the same commands run on Linux tmpfs. Names on the left point to inodes on the right; dashed lines show where a symbolic link resolves. Commands: ln, ln -s, rm, mv, mkdir, echo TEXT > FILE, cat, open, read FD, close FD. A button fills the prompt; press Enter to run it.";

export function render(): string {
  const s = initialState();
  return [
    `<figure class="link-graph">`,
    `<div class="lg-graph" data-part="graph">${graphs(s)}</div>`,
    `<p class="lg-sr" data-part="describe">${esc(describe(s))}</p>`,
    `<div class="lg-term">`,
    `<div class="lg-lines" data-part="lines" aria-live="polite">${transcript(s)}</div>`,
    `<form class="lg-prompt" data-part="form"><label class="lg-ps1" for="lg-cmd">$</label><input type="text" id="lg-cmd" name="cmd" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ln notes.txt shared.txt" aria-label="Command" disabled><button type="submit" name="run" disabled>Run</button></form>`,
    `</div>`,
    `<div class="lg-ex">${EXAMPLES.map((e) => `<button type="button" name="ex" value="${esc(e)}" disabled>${esc(e)}</button>`).join("")}<button type="button" name="reset" class="lg-reset" disabled>Reset</button></div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
