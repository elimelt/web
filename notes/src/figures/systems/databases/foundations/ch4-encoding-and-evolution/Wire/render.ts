import { esc } from "../../../../../../lib/format.ts";
import { V1, RECORD, avroPieces, flat, jsonBytes, jsonPieces, protoPieces, type Piece, type Value } from "../model.ts";
import { hex } from "../strip.ts";

const printable = (b: number[]): boolean => b.every((x) => x > 32 && x < 127);

function cells(p: Piece, isText: boolean): string {
  return p.cuts
    .map((c) => {
      const chars = isText && c.role === "val";
      // Text is shown as text; an accented letter falls back to its bytes.
      const one = (b: number) => `<i>${chars && printable([b]) ? esc(String.fromCharCode(b)) : hex(b)}</i>`;
      return `<span class="wi-${c.role}">${c.bytes.map(one).join("")}</span>`;
    })
    .join("");
}

const long = (n: number): string => `${n} byte${n === 1 ? "" : "s"} long`;

/** What the bytes themselves say, format by format. */
export function rowHtml(i: number, record: Record<string, Value>): string {
  const f = V1[i];
  const isText = f.kind === "string";
  const n = isText ? new TextEncoder().encode(record[f.id] as string).length : 0;
  const [json, proto, avro] = [jsonPieces(V1, record)[i], protoPieces(V1, record)[i], avroPieces(V1, record)[i]];
  const cell = (label: string, bytes: string, says: string) =>
    `<div class="wi-cell"><span class="wi-format">${label}</span><span class="wi-code">${bytes}</span><span class="wi-says">${says}</span></div>`;
  return (
    cell("JSON", json.cuts.map((c) => `<span class="wi-${c.role} wi-text">${esc(c.text)}</span>`).join(""), "") +
    cell("Protobuf", cells(proto, isText), proto.cuts.length ? `field ${f.number}, ${isText ? long(n) : "a number"}` : "nothing is written") +
    cell("Avro", cells(avro, isText), isText ? long(n) : "")
  );
}

export const totals = (record: Record<string, Value>): [number, number, number] => [
  jsonBytes(V1, record),
  flat(protoPieces(V1, record)).length,
  flat(avroPieces(V1, record)).length,
];

function input(id: string, kind: string, v: Value): string {
  if (kind === "bool") return `<input type="checkbox" name="${id}" id="wi-${id}" disabled${v ? " checked" : ""}>`;
  return `<input type="text" name="${id}" id="wi-${id}" value="${esc(String(v))}" maxlength="${kind === "string" ? 24 : 20}"${kind === "int64" ? ' inputmode="numeric"' : ""} autocomplete="off" spellcheck="false" disabled>`;
}

export function render(record = RECORD): string {
  const [j, p, a] = totals(record);
  const head = [["JSON", j], ["Protobuf", p], ["Avro", a]].map(([n, b], k) => `<div class="wi-total"><b>${n}</b> <span data-part="total-${k}">${b}</span> bytes</div>`).join("");
  return (
    `<div class="wi-row wi-head"><div class="wi-field"></div>${head}</div>` +
    V1.map(
      (f, i) =>
        `<div class="wi-row"><div class="wi-field"><label for="wi-${f.id}">${f.name}</label>${input(f.id, f.kind, record[f.id])}</div>` +
        `<div class="wi-cells" data-part="row-${i}">${rowHtml(i, record)}</div></div>`,
    ).join("") +
    `<p class="wi-key"><span class="wi-id">which field</span> <span class="wi-len">how long</span> <span class="wi-val">the value</span></p>`
  );
}
