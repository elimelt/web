// Markup for the map the reader writes and what each side then sees.
import { esc } from "#lib/format.ts";
import { access, created, FILES, validate, type Line, type Problem, type RawLine, type Verdict, type Writer } from "./model.ts";

/** Lines of the box that aren't blank, as three fields; a line with another count of fields can't be read. */
export function rawLines(text: string): RawLine[] {
  return text.split("\n").slice(0, 400).filter((l) => l.trim()).map((l) => {
    const f = l.trim().split(/\s+/);
    return f.length === 3 ? (f as RawLine) : ["?", "?", "?"];
  });
}

export function why(p: Problem): string {
  const at = "line" in p ? `line ${p.line + 1}` : "";
  switch (p.kind) {
    case "parse": return `${at} isn’t three numbers: first ID inside, first ID on the host, how many`;
    case "zero": return `${at} maps no ID`;
    case "start": return `${at} uses 4294967295, which stands for “no ID”`;
    case "wrap": return `${at} runs past the largest ID`;
    case "overlap": return `${at} maps an ID that line ${p.with + 1} already maps ${p.side === "inside" ? "inside" : "on the host"}`;
    case "toomany": return "340 lines is the most";
    case "empty": return "the map is empty";
    case "unprivileged": return p.reason === "id" ? "uid 1000 may map only itself" : p.reason === "count" ? "uid 1000 may map one ID, its own" : "uid 1000 may write one line";
  }
}

export function status(v: Verdict): string {
  if (v.ok) return "The kernel accepts the map.";
  return `<b>${v.errno === "EPERM" ? "Operation not permitted" : "Invalid argument"}</b>: ${esc(why(v.problem))}. Nothing is mapped.`;
}

const MODE: Record<number, string> = { 0o600: "rw-------", 0o644: "rw-r--r--", 0o666: "rw-rw-rw-" };

export function rows(map: Line[]): string {
  const cell = (inside: number, mapped: boolean) => `<td class="${mapped ? "yes" : "no"}">${inside}</td>`;
  const files = FILES.map((f) => {
    const a = access(map, f);
    return `<tr><th scope="row"><code>${esc(f.name)}</code> <small>${MODE[f.mode]}</small></th><td>${f.owner}</td>${cell(a.inside, a.mapped)}<td>${a.write === "ok" ? "yes" : "no"}</td></tr>`;
  });
  const n = created(map);
  const mapped = map.some((l) => n.outside >= l.outside && n.outside < l.outside + l.count);
  return `${files.join("")}<tr class="new"><th scope="row">a file made inside</th><td>${n.outside}</td>${cell(n.inside, mapped)}<td>yes</td></tr>`;
}

export function draw(text: string, writer: Writer): { rows: string; status: string; ok: boolean } {
  const v = validate(rawLines(text), writer);
  return { rows: rows(v.ok ? v.map : []), status: status(v), ok: v.ok };
}

export function render(text: string, writer: Writer): string {
  const d = draw(text, writer);
  const radio = (w: Writer, label: string) => `<label><input type="radio" name="writer" value="${w}"${w === writer ? " checked" : ""} disabled> ${label}</label>`;
  return `<div class="edit"><div class="map"><label for="ns-map-text"><code>uid_map</code>: first ID inside, first ID on the host, how many</label>
<textarea id="ns-map-text" name="map" rows="2" maxlength="8000" spellcheck="false" autocapitalize="off" autocomplete="off" disabled>${esc(text)}</textarea></div>
<fieldset><legend>Written by</legend>${radio("self", "uid 1000, who made the namespace")}${radio("root", "the host’s root")}</fieldset></div>
<p class="status" data-part="status" aria-live="polite">${d.status}</p>
<table><thead><tr><th scope="col">File</th><th scope="col">Owner on the host</th><th scope="col">Owner inside</th><th scope="col">Can it be written from inside?</th></tr></thead><tbody data-part="rows">${d.rows}</tbody></table>`;
}
