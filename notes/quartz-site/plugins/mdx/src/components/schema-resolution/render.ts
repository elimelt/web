// The schema resolution figure's markup, shared by the build and the browser:
// the writer's schema, the reader's editable schema, one result column per
// format, and the writer's bytes colored by the reader field that read them.

import { esc } from "../../shared/format";
import { FORMAT_LABEL, FORMATS, initialReader, resolve, TYPES, WRITER, type Cell, type Format, type FormatResult, type FType, type ReaderField, type Value } from "./model";

export interface State {
  reader: ReaderField[];
  strip: Format;
}

export const initialState = (): State => ({ reader: initialReader(), strip: "protobuf" });

const SHORT: Record<FType, string> = { string: "string", opt_string: "opt string", bytes: "bytes", int64: "int64", int32: "int32", bool: "bool" };

export function show(v: Value | undefined, max = 12): string {
  let s: string;
  if (v === undefined) s = "";
  else if (v === null) s = "None";
  else if (typeof v === "bigint") s = v.toString().replace("-", "−");
  else if (typeof v === "boolean") s = v ? "true" : "false";
  else if (v instanceof Uint8Array) s = `0x${[...v.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("")}${v.length > 4 ? "…" : ""}`;
  else s = `"${v}"`;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function writerCard(): string {
  const rows = WRITER.map((f) => `<li><span class="schema-resolution-tag">${f.tag}</span><span>${f.name}</span><span class="schema-resolution-type">${SHORT[f.type]}</span></li>`).join("");
  return `<div class="schema-resolution-card schema-resolution-writer"><p class="schema-resolution-title">Writer (v1)</p><ul>${rows}</ul></div>`;
}

export function readerRows(state: State, disabled: boolean): string {
  const d = disabled ? " disabled" : "";
  return state.reader
    .map((f, i) => {
      const old = f.origin !== null ? WRITER[f.origin].name : null;
      const opts = TYPES.map((t) => `<option value="${t}"${t === f.type ? " selected" : ""}>${SHORT[t]}</option>`).join("");
      const alias = old && old !== f.name
        ? `<input type="checkbox" name="alias" data-row="${i}" aria-label="Avro alias ${old} for ${esc(f.name)}" title="Avro alias: ${old}"${f.aliases.length ? " checked" : ""}${d}>`
        : `<span></span>`;
      return `<div class="schema-resolution-row"><span class="schema-resolution-chip schema-resolution-c${i % 10}"></span>` +
        `<input type="number" name="tag" data-row="${i}" min="1" max="999" value="${f.tag}" aria-label="Tag of ${esc(f.name)}"${d}>` +
        `<input type="text" name="name" data-row="${i}" value="${esc(f.name)}" spellcheck="false" aria-label="Name of field ${i + 1}"${d}>` +
        `<select name="type" data-row="${i}" aria-label="Type of ${esc(f.name)}"${d}>${opts}</select>` +
        `<input type="checkbox" name="default" data-row="${i}" aria-label="${esc(f.name)} has a default"${f.hasDefault ? " checked" : ""}${d}>` +
        alias +
        `<button type="button" name="up" data-row="${i}" aria-label="Move ${esc(f.name)} up"${i === 0 ? " disabled" : d}>↑</button>` +
        `<button type="button" name="remove" data-row="${i}" aria-label="Remove ${esc(f.name)}"${d}>×</button></div>`;
    })
    .join("");
}

function readerCard(state: State, disabled: boolean): string {
  const d = disabled ? " disabled" : "";
  return `<div class="schema-resolution-card schema-resolution-reader"><p class="schema-resolution-title">Reader <span class="schema-resolution-actions"><button type="button" name="add"${d}>Add field</button><button type="button" name="reset"${d}>Reset</button></span></p>` +
    `<div class="schema-resolution-row schema-resolution-head" aria-hidden="true"><span></span><span>tag</span><span>name</span><span>type</span><span title="has a default">def.</span><span title="Avro alias for the old name">alias</span><span></span><span></span></div>` +
    `<div data-part="rows">${readerRows(state, disabled)}</div></div>`;
}

function cell(c: Cell): string {
  if (c.state === "absent") return `<td class="is-absent"></td>`;
  if (c.state === "ok") return `<td class="is-ok" aria-label="read correctly">✓</td>`;
  const full = show(c.value, 80);
  if (c.state === "default") return `<td class="is-default" title="${esc(full)}">${esc(show(c.value, 10))}</td>`;
  const want = c.expected === undefined ? "nothing (no such field was written)" : show(c.expected, 80);
  return `<td class="is-wrong" title="${esc(`read ${full}, written ${want}`)}">${esc(show(c.value, 10))}</td>`;
}

export function results(state: State, rs: FormatResult[], disabled: boolean): string {
  const d = disabled ? " disabled" : "";
  const head = rs
    .map((r) => {
      const [long, short] = FORMAT_LABEL[r.format];
      return `<th scope="col"><button type="button" name="strip" value="${r.format}" aria-pressed="${state.strip === r.format}" aria-label="${long}: show its bytes"${d}><span class="schema-resolution-long">${long}</span><span class="schema-resolution-short">${short}</span></button></th>`;
    })
    .join("");
  const status = rs
    .map((r) => `<td class="schema-resolution-status is-${r.status}">${r.status === "error" ? esc(r.error!) : r.status === "wrong" ? "wrong values" : "ok"}</td>`)
    .join("");
  const rows = state.reader
    .map((f, i) => `<tr><th scope="row"><span class="schema-resolution-chip schema-resolution-c${i % 10}"></span>${esc(f.name)}</th>${rs.map((r) => cell(r.cells[i])).join("")}</tr>`)
    .join("");
  return `<table class="schema-resolution-table"><thead><tr><th scope="col">reader field</th>${head}</tr></thead><tbody><tr class="schema-resolution-statusrow"><th scope="row">result</th>${status}</tr>${rows}</tbody></table>`;
}

export function strip(state: State, rs: FormatResult[]): string {
  const r = rs.find((x) => x.format === state.strip)!;
  const text = r.format === "json";
  const owner = new Array(r.bytes.length).fill(-2);
  for (const s of r.spans) for (let k = s.start; k < s.end && k < owner.length; k++) owner[k] = s.field;
  let html = "";
  let k = 0;
  const dec = new TextDecoder();
  while (k < r.bytes.length) {
    let e = k;
    while (e < r.bytes.length && owner[e] === owner[k]) e++;
    const f = owner[k];
    const cls = f >= 0 ? `schema-resolution-c${f % 10}` : f === -1 ? "is-skipped" : "is-unread";
    const body = text ? esc(dec.decode(r.bytes.slice(k, e))) : [...r.bytes.slice(k, e)].map((b) => `<i>${b.toString(16).padStart(2, "0")}</i>`).join("");
    const who = f >= 0 ? state.reader[f]?.name ?? "" : f === -1 ? "skipped" : "not read";
    html += `<span class="${cls}" title="${esc(who)}">${body}</span>`;
    k = e;
  }
  const [long] = FORMAT_LABEL[r.format];
  const note = r.format === "avro-w" || r.format === "json" ? "matched by name" : r.format === "avro-a" ? "read by position" : "matched by tag and type";
  return `<p class="schema-resolution-striphead">${long}: the writer's ${r.bytes.length} bytes, ${note}; each colored by the reader field that took it, gray where skipped, plain where not read.</p><div class="schema-resolution-bytes${text ? " is-text" : ""}">${html}</div>`;
}

export function render(): string {
  const state = initialState();
  const rs = resolve(state.reader);
  return `<figure class="schema-resolution">
<div class="schema-resolution-schemas">${writerCard()}${readerCard(state, true)}</div>
<div class="schema-resolution-results" data-part="results">${results(state, rs, true)}</div>
<div class="schema-resolution-strip" data-part="strip">${strip(state, rs)}</div>
<figcaption>The first record of the PyPI sample (cryptography 0.1), written with v1 and read with the reader's schema by each format's rules as Python protobuf, thriftpy2 and fastavro apply them (a model of those rules, checked against the recorded runs). Edit the reader: rename, retag, retype, remove, reorder or add fields. ✓ means the value read equals the value written; a value in red differs from it, or was read for a field the writer never wrote; a value in gray is a default. JSON is read by application code with a list of field names and their defaults.</figcaption>
</figure>`;
}

export { FORMATS };
