// Bytes drawn as cells, cut into the stretches a reader takes them for.
import { esc } from "../../../../../lib/format.ts";
import { type Cut, type Read, type Value } from "./model.ts";

export const show = (v: Value): string => (typeof v === "string" ? `“${v}”` : typeof v === "bigint" ? v.toLocaleString("en-US") : String(v));
export const hex = (b: number): string => b.toString(16).padStart(2, "0");

export interface Label {
  name: string;
  value?: string;
  look?: "odd" | "idle";
}

export const cut = (bytes: ArrayLike<number>, { name, value, look }: Label): string =>
  `<span class="es-cut${look ? ` es-${look}` : ""}"><span class="es-bytes">${Array.from(bytes, (b) => `<i>${hex(b)}</i>`).join("")}</span>` +
  `<span class="es-name">${esc(name)}</span>${value === undefined ? "" : `<span class="es-value">${esc(value)}</span>`}</span>`;

/** The bytes as one reader cut them. */
export function strip(read: Read, label: (c: Cut) => Label): string {
  return `<p class="es-strip">${read.cuts.map((c) => cut(read.bytes.slice(c.start, c.end), label(c))).join("")}</p>`;
}
