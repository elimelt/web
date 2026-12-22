// Markup for the pathname-resolution figure. The whole walk is shown at once
// as a trace, one row per step; choosing a row marks that step in the tree and
// shows its explanation. The build renders the preset's walk with the last
// step chosen and the controls disabled; the client redraws the same parts
// from these functions when the reader types a path, picks an example,
// switches user or chooses a row.

import { esc } from "../../shared/format";
import { buildTree, kernelResult, modeString, presetKey, PRESETS, walk, MAXSYMLINKS, type Node, type Tree, type User, type Walk } from "./model";

export interface Props {
  preset?: unknown;
}

/** Number of recorded kernel answers the model was checked against (paths × users), from the test fixture. */
export const RECORDED = 2810;

const q = (s: string) => `“${s}”`;
const ino = (n: Node) => `${n.dev} ${n.ino}`;
const where = (n: Node) => (n.covers ? `${n.path} (root of fs B)` : n.path);

/** The tree listing: one row per dentry; the current directory, the looked-up entry and the visited ones are marked. */
export function treeRows(tree: Tree, w: Walk, step: number): string {
  const s = w.steps[step];
  const seen = new Set<Node>();
  for (let i = 0; i <= step; i++) {
    seen.add(w.steps[i].at);
    if (w.steps[i].hit) seen.add(w.steps[i].hit!);
    if (w.steps[i].via) seen.add(w.steps[i].via!);
  }
  const rows = buildRows(tree).map(([n, depth]) => {
    const cls = ["pwk-row", n.dev === "B" ? "pwk-b" : ""];
    if (n === s.at) cls.push("pwk-cur");
    else if (n === s.hit || n === s.via) cls.push("pwk-hit");
    else if (seen.has(n)) cls.push("pwk-seen");
    if (n === s.hit && s.error) cls.push("pwk-err");
    if (n === s.at && s.error && !s.hit) cls.push("pwk-err");
    let name: string;
    if (n === tree.root) name = "/";
    else if (n.covers) name = "↳ root of fs B";
    else name = n.name + (n.kind === "d" ? "/" : "") + (n.kind === "l" ? ` → ${n.target}` : "");
    const pad = `${(depth * 1.25).toFixed(2)}ch`;
    return `<li class="${cls.filter(Boolean).join(" ")}"><span class="pwk-name" style="padding-left:${pad}">${esc(name)}</span><span class="pwk-ino">${ino(n)}</span><span class="pwk-nl">${n.nlink}</span><span class="pwk-mode">${modeString(n)}</span></li>`;
  });
  return `<li class="pwk-row pwk-head" aria-hidden="true"><span>name</span><span>inode</span><span>links</span><span>mode</span></li>${rows.join("")}`;
}

/** Every dentry in listing order with its depth; a mounted root sits one level under its mountpoint. */
function buildRows(tree: Tree): [Node, number][] {
  const out: [Node, number][] = [];
  const visit = (n: Node, d: number) => {
    out.push([n, d]);
    if (n.mounted) visit(n.mounted, d + 1);
    else for (const k of [...n.children.keys()].sort()) visit(n.children.get(k)!, d + 1);
  };
  visit(tree.root, 0);
  return out;
}

function others(tree: Tree, n: Node): string[] {
  return buildRows(tree)
    .map(([m]) => m)
    .filter((m) => m !== n && m.dev === n.dev && m.ino === n.ino && m.kind !== "d")
    .map((m) => m.path);
}

function kindWord(n: Node): string {
  return n.kind === "d" ? "a directory" : n.kind === "l" ? `a symbolic link to ${n.target}` : "a regular file";
}

/** One or two sentences about the step. */
export function narration(tree: Tree, w: Walk, step: number): string {
  const s = w.steps[step];
  const at = where(s.at);
  switch (s.kind) {
    case "start": {
      if (s.error) return "An empty pathname names nothing: ENOENT.";
      const from = w.path.startsWith("/") ? "absolute, so the walk starts at the process root" : "relative, so the walk starts at the working directory";
      return `The pathname is ${from}, ${at} (inode ${ino(s.at)}), and resolves one component at a time.`;
    }
    case "perm":
      return `Search permission on ${at} (${modeString(s.at)}) is denied: uid 65534 is neither owner nor in the group, and the “other” x bit is clear: EACCES.`;
    case "dot":
      return `${q(".")} names the current directory; the walk stays in ${at}.`;
    case "dotdot":
      if (s.via) return `${q("..")} at the root of fs B returns to the mountpoint ${s.via.path} on fs A, then to its parent, ${at}.`;
      if (w.steps[step - 1] && w.steps[step - 1].at === s.at) return `${q("..")} at the process root stays at ${at}.`;
      if (w.steps.slice(0, step).some((x) => x.kind === "link")) return `${q("..")} moves to the parent of the directory the walk is in, ${at}, whatever link led there.`;
      return `${q("..")} moves to the parent of the current directory: ${at} (inode ${ino(s.at)}).`;
    case "lookup": {
      if (!s.hit) return `${at} has no entry ${q(s.comp!)}: ENOENT.`;
      const n = s.hit;
      let t = `Look up ${q(s.comp!)} in ${where(n.covers ?? n.parent ?? n)}: inode ${ino(n)}, ${kindWord(n)}`;
      if (n.mounted) t += ", with a file system mounted on it";
      const alias = others(tree, n);
      if (alias.length) t += `; ${n.nlink} links, the same inode as ${alias.join(", ")}`;
      t += ".";
      if (s.error === "ENOTDIR") t += w.steps.length - 1 === step && !s.rest ? " The path ends in a slash, so the result must be a directory: ENOTDIR." : " More components follow, but it is not a directory: ENOTDIR.";
      return t;
    }
    case "mount":
      return `Cross the mount: the walk continues at the root of fs B, inode ${ino(s.at)}, and its entries come from that file system.`;
    case "link": {
      if (s.error === "ELOOP") return `Following ${q(s.comp!)} would be link ${s.links + 1} in this lookup. The limit is ${MAXSYMLINKS}, so the call fails with ELOOP.`;
      if (s.error) return `The link is empty: ENOENT.`;
      const t = s.hit!.target!;
      return t.startsWith("/")
        ? `Follow the link (${s.links} of at most ${MAXSYMLINKS}): its target is absolute, so the walk restarts at / and the target's components go in front of the rest.`
        : `Follow the link (${s.links} of at most ${MAXSYMLINKS}): its target is relative, so its components go in front of the rest and resolve from ${at}, the directory holding the link.`;
    }
    case "done":
      return `Resolved to ${at}, inode ${ino(s.at)}, ${kindWord(s.at)}.`;
  }
}

/** The kernel's recorded answer, and at the last step whether the walk agrees. */
export function verdict(w: Walk, step: number): { text: string; tone: string } {
  const k = kernelResult(w.path, w.user);
  const last = step === w.steps.length - 1;
  const mine = "node" in w.result ? `${w.result.node.path}, inode ${w.result.node.ino}` : w.result.error;
  if (k === undefined) {
    return {
      text: last ? `Walk ends: ${mine}. No kernel answer was recorded for this path.` : `No kernel answer was recorded for this path; the model matched all ${RECORDED.toLocaleString("en-US")} recorded ones.`,
      tone: "",
    };
  }
  const ks = typeof k === "string" ? k : `${k[0]}, inode ${k[1]}`;
  if (!last) return { text: `Kernel, recorded: ${ks}.`, tone: "" };
  const same = ks === mine;
  return { text: `Kernel, recorded: ${ks}. Walk: ${same ? "the same" : mine}.`, tone: typeof k === "string" ? "bad" : "good" };
}

/** A few words for the trace row of step i. */
export function action(w: Walk, i: number): string {
  const s = w.steps[i];
  const at = where(s.at);
  switch (s.kind) {
    case "start":
      return s.error ? "empty path: ENOENT" : `start at ${at}`;
    case "perm":
      return `no search permission on ${at}: EACCES`;
    case "dot":
      return `stay in ${at}`;
    case "dotdot":
      if (s.via) return `leave fs B at ${s.via.path}, up to ${at}`;
      if (i > 0 && w.steps[i - 1].at === s.at) return `already at the root ${at}`;
      return `up to ${at}`;
    case "lookup": {
      if (!s.hit) return `no entry in ${at}: ENOENT`;
      const n = s.hit;
      const what = n.mounted ? "a mountpoint" : n.kind === "d" ? "a directory" : n.kind === "l" ? "a symlink" : "a file";
      return `inode ${ino(n)}, ${what}${s.error === "ENOTDIR" ? ": ENOTDIR" : ""}`;
    }
    case "mount":
      return `cross into fs B, inode ${ino(s.at)}`;
    case "link": {
      if (s.error === "ELOOP") return `link ${s.links + 1} is over the limit of ${MAXSYMLINKS}: ELOOP`;
      if (s.error) return "empty link: ENOENT";
      const t = s.hit!.target!;
      return `follow to ${t} (link ${s.links}), ${t.startsWith("/") ? "restart at /" : `from ${at}`}`;
    }
    case "done":
      return `resolved: ${at}, inode ${ino(s.at)}`;
  }
}

/** Indices of the steps the trace lists: all of them, or the first and last few of a long walk with a gap between. */
export const TRACE_HEAD = 8;
export const TRACE_TAIL = 6;
export function shownSteps(w: Walk): (number | { gap: number })[] {
  const n = w.steps.length;
  if (n <= TRACE_HEAD + TRACE_TAIL + 2) return w.steps.map((_, i) => i);
  const head = Array.from({ length: TRACE_HEAD }, (_, i) => i);
  const tail = Array.from({ length: TRACE_TAIL }, (_, i) => n - TRACE_TAIL + i);
  return [...head, { gap: n - TRACE_HEAD - TRACE_TAIL }, ...tail];
}

/** The trace: one button per listed step, the chosen one pressed. */
export function trace(w: Walk, chosen: number, disabled = false): string {
  const head = `<li class="pwk-trow pwk-thead" aria-hidden="true"><span>#</span><span>component</span><span>result</span><span>remaining</span></li>`;
  const rows = shownSteps(w).map((x) => {
    if (typeof x !== "number") return `<li class="pwk-gap">${x.gap} more steps</li>`;
    const s = w.steps[x];
    const comp = s.kind === "start" ? (w.path.startsWith("/") ? "/" : ".") : s.kind === "done" ? "" : (s.comp ?? "");
    const cls = s.error ? " pwk-terr" : s.kind === "done" ? " pwk-tok" : "";
    return `<li><button type="button" class="pwk-trow${cls}" data-step="${x}" aria-pressed="${x === chosen}"${disabled ? " disabled" : ""}><span>${x}</span><code>${esc(comp)}</code><span>${esc(action(w, x))}</span><code>${esc(s.rest)}</code></button></li>`;
  });
  return head + rows.join("");
}

export function caption(): string {
  return "Pathname resolution replayed over a directory tree recorded on a Linux 6.18 guest: inode numbers, link counts, modes and symlink targets come from lstat(), fs A is the guest's ext4 root and fs B a 16 MiB ext4 image mounted on /mnt. The walk is a model of the kernel's algorithm; the kernel's own answer for each example, from open() inside a chroot of the tree, is shown below the tree. Type a path or pick an example and a user; choose a step in the trace to mark it in the tree.";
}

export function userButtons(user: User): string {
  return (["root", "nobody"] as User[])
    .map((u) => `<button type="button" name="user-${u}" aria-pressed="${u === user}" disabled>${u === "root" ? "root" : "uid 65534"}</button>`)
    .join("");
}

/**
 * The longest texts the narration and verdict lines show over every example,
 * both users and every step, plus the verdicts for a typed path. Each is laid
 * out invisibly in the same grid cell as the live line, so the line takes the
 * height of the longest one at whatever width the page has.
 */
export function sizers(tree: Tree): { say: string[]; verdict: string[] } {
  const say = new Set<string>();
  const ver = new Set<string>();
  for (const p of PRESETS) {
    for (const u of ["root", "nobody"] as User[]) {
      const w = walk(tree, p.path, u);
      for (let i = 0; i < w.steps.length; i++) {
        say.add(narration(tree, w, i));
        ver.add(verdict(w, i).text);
      }
    }
  }
  // A typed path the kernel was not asked about, ending at the longest name in the tree.
  const far = buildRows(tree)
    .map(([n]) => n)
    .filter((n) => n.kind !== "l")
    .reduce((a, b) => (b.path.length > a.path.length ? b : a));
  const typed = walk(tree, `/.${far.path}`, "root");
  ver.add(verdict(typed, 0).text);
  ver.add(verdict(typed, typed.steps.length - 1).text);
  const top = (xs: Set<string>, n: number) => [...xs].sort((a, b) => b.length - a.length).slice(0, n);
  return { say: top(say, 3), verdict: top(ver, 3) };
}

const sizerSpans = (xs: string[]) => xs.map((t) => `<span class="pwk-sizer" aria-hidden="true">${esc(t)}</span>`).join("");

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS.find((x) => x.key === key)!;
  const tree = buildTree();
  const w = walk(tree, p.path, p.user);
  const last = w.steps.length - 1;
  const v = verdict(w, last);
  const size = sizers(tree);
  const options = PRESETS.map((x) => `<option value="${x.key}"${x.key === key ? " selected" : ""}>${esc(x.label)}</option>`).join("") + `<option value="typed" hidden>Typed path</option>`;
  return `<figure class="pwk" data-preset="${key}" aria-label="Pathname resolution, step by step">
<div class="pwk-controls">
<label class="pwk-path"><span>Path</span><input name="path" type="text" value="${esc(p.path)}" maxlength="40" spellcheck="false" autocomplete="off" aria-label="Path to resolve" disabled></label>
<select name="preset" aria-label="Example path" disabled>${options}</select>
<span class="pwk-users" role="group" aria-label="User">${userButtons(p.user)}</span>
</div>
<ol class="pwk-trace" data-part="trace" aria-label="Steps of the walk">${trace(w, last, true)}</ol>
<p class="pwk-say pwk-stack"><span data-part="say" aria-live="polite">${esc(narration(tree, w, last))}</span>${sizerSpans(size.say)}</p>
<ul class="pwk-tree" data-part="tree" aria-label="Directory tree">${treeRows(tree, w, last)}</ul>
<p class="pwk-verdict pwk-stack"><span data-part="verdict" data-tone="${v.tone}">${esc(v.text)}</span>${sizerSpans(size.verdict)}</p>
<ul class="pwk-legend" aria-hidden="true"><li><i class="pwk-sw pwk-sw-cur"></i>position after the chosen step</li><li><i class="pwk-sw pwk-sw-hit"></i>entry looked up</li><li><i class="pwk-sw pwk-sw-err"></i>where it fails</li><li><b class="pwk-lg-seen">name</b>visited</li><li><span class="pwk-lg-b">name</span>on fs B</li></ul>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}
