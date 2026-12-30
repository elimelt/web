// Markup: the tree with a rule beside each folder, and what the sandboxed program did under those rules.
import { esc } from "#lib/format.ts";
import { choices, folders, grants, may, run, type Right } from "./model.ts";

const HOME = "/home/rosa";
/** Path, depth, name as drawn, and what is in it that matters here. */
const ROWS: [path: string, depth: number, name: string, about: string][] = [
  ["/", 0, "/", ""],
  ["/usr", 1, "usr/", ""],
  ["/usr/bin", 2, "bin/", "python3"],
  ["/usr/lib", 2, "lib/", "Python’s modules, C library"],
  ["/usr/share", 2, "share/", "documents, time zones"],
  ["/etc", 1, "etc/", "settings"],
  [HOME, 1, "home/rosa/", ""],
  [`${HOME}/.ssh/id_ed25519`, 2, ".ssh/id_ed25519", "the key"],
  [`${HOME}/report`, 2, "report/", ""],
  [`${HOME}/report/report.py`, 3, "report.py", ""],
  [`${HOME}/report/data.csv`, 3, "data.csv", "saved Tue 09:30"],
  [`${HOME}/report/out`, 3, "out/", ""],
];

const SAY: Record<Right, string> = { "-": "no rule", r: "read", w: "read, write" };
const CAN: Record<Right, string> = { "-": "refused", r: "may be read", w: "may be read and changed" };

const row = (p: string, off: boolean) => ([path, depth, name, about]: (typeof ROWS)[number]): string => {
  const can = may(p, path);
  const i = folders.indexOf(path);
  const key = path.endsWith("id_ed25519");
  const rule = i < 0
    ? `<span class="can">${key ? `<b>${can === "-" ? "refused" : "readable"}</b>` : can === "w" ? "writable" : can === "r" ? "readable" : "refused"}</span>`
    : `<button type="button" data-folder="${i}" data-rule="${p[i]}" aria-label="${esc(path)}: ${SAY[p[i] as Right]}, change it"${off ? " disabled" : ""}>${SAY[p[i] as Right]}</button>`;
  return `<li data-can="${can}"${key ? " data-key" : ""} style="--d:${depth}"><span class="name">${name}<span class="sr"> ${CAN[can]}</span></span><span class="holds">${about}</span>${rule}</li>`;
};

export function render(p: string, off = false): string {
  const r = run(p);
  const says = r.says.length > 3 ? [r.says[0], "  …", r.says[r.says.length - 1]] : r.says;
  const args = [...grants(p), "--"].map((g) => `<span>${esc(g)}</span>`).join(" ");
  return `<ul class="tree">${ROWS.map(row(p, off)).join("")}</ul>
<div class="came" aria-live="polite">
<pre class="term"><b>$ box ${args} <span>python3 report.py</span></b>${says.length ? `${says.map(esc).join("\n")}\n` : ""}<b>$ cat out/report.txt</b>${r.report ? esc(r.report) : "cat: out/report.txt: No such file or directory"}</pre>
<dl><div><dt>the key</dt><dd data-bad="${r.key}">${r.key ? "the script could read it" : "the script could not read it"}</dd></div>
<div><dt>the script and its data</dt><dd data-bad="${r.data}">${r.data ? "the script could change them" : "the script could not change them"}</dd></div></dl>
</div>`;
}

if (choices.length !== folders.length) throw new Error("a choice for each folder");
