import { esc } from "../../../../../../lib/format.ts";
import { READERS, V1, judge, valueOf, type Field, type ReaderId, type Verdict } from "../model.ts";
import { show, strip } from "../strip.ts";

export type Way = "newReadsOld" | "oldReadsNew";
export interface Pick {
  reader: ReaderId;
  way: Way;
}

export const without = (id: string): Field[] => V1.filter((f) => f.id !== id);
export const added = (over: Partial<Field> = {}): Field => ({ id: "new1", name: "downloads", number: 6, kind: "int64", added: true, ...over });

/** Edits that sentences in the note name. */
export const STATES: Record<string, () => Field[]> = {
  same: () => [...V1],
  drop: () => without("version"),
  add: () => [...V1, added()],
  rename: () => V1.map((f) => (f.id === "version" ? { ...f, name: "release" } : f)),
  swap: () => [V1[0], V1[1], V1[3], V1[2], V1[4]],
  "reuse-number": () => [...without("size"), added({ number: 5 })],
  "reuse-name": () => [...without("size"), added({ name: "size" })],
};

export const verdict = (v2: Field[], p: Pick): Verdict => (p.way === "newReadsOld" ? judge(p.reader, V1, v2) : judge(p.reader, v2, V1));

const WORD: Record<Verdict["state"], string> = { right: "Right", filled: "Filled in", error: "Stops", wrong: "Wrong", invalid: "Not a schema" };

function cellHtml(v2: Field[], p: Pick, chosen: Pick): string {
  const v = verdict(v2, p);
  // Whose value a wrong field holds, where the reader took one whole field for another.
  const [writer, who] = p.way === "newReadsOld" ? [V1, "old"] : [v2, "new"];
  const taken = (f: Field): string => {
    const from = v.state !== "wrong" || p.reader === "alone" ? undefined : writer.find((w) => (p.reader === "proto" ? w.number === f.number : w.name === f.name));
    return from ? `, the ${who} ${from.name}` : "";
  };
  const values = v.odd.map((o) => `${o.field.name} = ${show(o.value)}${taken(o.field)}`);
  const detail = v.error ?? values.slice(0, 2).join(", ") + (values.length > 2 ? ` and ${values.length - 2} more` : "");
  const on = p.reader === chosen.reader && p.way === chosen.way;
  return `<td><button type="button" class="ev-cell ev-${v.state}" data-reader="${p.reader}" data-way="${p.way}" aria-pressed="${on}"><b>${WORD[v.state]}${detail ? ":" : ""}</b>${detail ? ` <span>${esc(detail).replaceAll("_", "_<wbr>")}</span>` : ""}</button></td>`;
}

export function gridHtml(v2: Field[], chosen: Pick): string {
  return READERS.map(
    (r) =>
      `<tr><th scope="row">${r.label}</th>${cellHtml(v2, { reader: r.id, way: "newReadsOld" }, chosen)}${cellHtml(v2, { reader: r.id, way: "oldReadsNew" }, chosen)}</tr>`,
  ).join("");
}

/** The bytes behind the chosen cell, as that reader took them. */
export function bytesHtml(v2: Field[], p: Pick): string {
  const v = verdict(v2, p);
  const [writer, reader] = p.way === "newReadsOld" ? [V1, v2] : [v2, V1];
  const label = READERS.find((r) => r.id === p.reader)!.label;
  const who = p.way === "newReadsOld" ? "the new program reads an old record" : "the old program reads a new record";
  const head = `<p class="ev-who">${label}: ${who}</p>`;
  if (!v.read) return `${head}<p class="ev-none">${esc(v.error ?? "")}</p>`;
  const odd = new Set(v.state === "wrong" ? v.odd.map((o) => o.field.id) : []);
  if (p.reader === "json") {
    const cuts = writer.map((w) => {
      const f = reader.find((x) => x.name === w.name);
      const bad = f && f.id !== w.id;
      return `<span class="ev-pair${f ? (bad ? " ev-odd" : "") : " ev-idle"}"><code>"${esc(w.name)}":${esc(typeof valueOf(w) === "string" ? JSON.stringify(valueOf(w)) : String(valueOf(w)))}</code><span>${f ? "used" : "ignored"}</span></span>`;
    });
    return `${head}<p class="ev-json">${cuts.join("")}</p>`;
  }
  const read = v.read;
  const body = strip(read, (c) => {
    if (!c.field) return { name: p.reader === "alone" ? "never read" : "skipped", look: "idle" };
    const value = read.values[reader.findIndex((f) => f.id === c.field!.id)];
    if (value === undefined) return { name: c.field.name, value: p.reader === "alone" ? "?" : undefined, look: p.reader === "alone" ? "odd" : undefined };
    return { name: c.field.name, value: show(value), look: odd.has(c.field.id) ? "odd" : undefined };
  });
  return head + body;
}

export function rowsHtml(v2: Field[]): string {
  return v2
    .map(
      (f, i) =>
        `<li data-id="${f.id}"><input name="number" value="${Number.isNaN(f.number) ? "" : f.number}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="Number of ${esc(f.name)}" disabled>` +
        `<input name="name" value="${esc(f.name)}" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Name of field ${i + 1}" disabled>` +
        `<span class="ev-kind">${f.kind === "string" ? "text" : f.kind === "bool" ? "yes/no" : "integer"}${f.added ? ", default 0" : ""}</span>` +
        `<button type="button" name="up" aria-label="Move ${esc(f.name)} up"${i ? "" : ' data-first=""'} disabled>↑</button>` +
        `<button type="button" name="delete" aria-label="Delete ${esc(f.name)}" disabled>×</button></li>`,
    )
    .join("");
}

export function tallyHtml(fooled: Set<string>): string {
  const names = READERS.filter((r) => fooled.has(r.id)).map((r) => r.label);
  return `Found so far: ${fooled.size} of 4 readers that go wrong without an error${names.length ? ` (${names.join("; ")})` : ""}.`;
}

export function fooledBy(v2: Field[]): ReaderId[] {
  return READERS.filter((r) => (["newReadsOld", "oldReadsNew"] as const).some((way) => verdict(v2, { reader: r.id, way }).state === "wrong")).map((r) => r.id);
}

export const OPENING: Pick = { reader: "alone", way: "newReadsOld" };

export function render(): string {
  const v2 = STATES.drop();
  return (
    `<div class="ev-schemas"><div class="ev-old"><p class="ev-title">Old schema</p><ol>${V1.map((f) => `<li><span>${f.number}</span> ${f.name}</li>`).join("")}</ol></div>` +
    `<div class="ev-new"><p class="ev-title">New schema</p><ol data-part="rows">${rowsHtml(v2)}</ol>` +
    `<p class="ev-actions"><button type="button" name="add" disabled>Add a field</button> <button type="button" name="same" disabled>Copy the old schema</button></p></div></div>` +
    `<table class="ev-grid"><thead><tr><td></td><th scope="col">New program, old record</th><th scope="col">Old program, new record</th></tr></thead><tbody data-part="grid">${gridHtml(v2, OPENING)}</tbody></table>` +
    `<p class="ev-tally" data-part="tally" role="status">${tallyHtml(new Set(fooledBy(v2)))}</p>` +
    `<div class="ev-bytes" data-part="bytes">${bytesHtml(v2, OPENING)}</div>`
  );
}
