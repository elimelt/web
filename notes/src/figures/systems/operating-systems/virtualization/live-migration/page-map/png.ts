// The opening map as a small PNG, made when the page is built, so that the
// figure is there before any script runs. Four colours, two bits a page.

import { crc32, deflateSync } from "node:zlib";
import { SIDE } from "./model.ts";

/** Waiting, sent, written again: --rule, --c-blue and --c-orange of note.css. */
export const LIGHT = ["#e2e2dd", "#2c66b5", "#dd6f1f"];
export const DARK = ["#2e2e2c", "#4b8fe0", "#d9772f"];

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

export function png(state: Uint8Array, colours: string[]): string {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIDE, 0);
  head.writeUInt32BE(SIDE, 4);
  head.set([2, 3, 0, 0, 0], 8);
  const row = SIDE / 4 + 1;
  const rows = Buffer.alloc(row * SIDE);
  state.forEach((s, i) => {
    const x = i % SIDE;
    rows[Math.floor(i / SIDE) * row + 1 + (x >> 2)] |= s << (6 - 2 * (x & 3));
  });
  const palette = Buffer.from(colours.map((c) => c.slice(1)).join(""), "hex");
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("PLTE", palette),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${file.toString("base64")}`;
}
