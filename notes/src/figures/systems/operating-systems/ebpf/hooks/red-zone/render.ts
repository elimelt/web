// The words below add()'s stack pointer at three moments, as a program on the
// nop read them (every.c and stack.bpf.c). Blue words were pushed on the way
// to the probe; the ones inside the red zone replace what add() kept there.

import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

const PUSHED = ["return address", "%rcx", "%r11", "%rax"];

interface Cell { text: string; value?: number; kind: "own" | "pushed" | "lost" | "free" }

const own = (i: number, below: number[]): Cell => (i < 2 ? { text: i ? "a" : "b", value: below[i], kind: "own" } : { text: "", kind: "free" });

/** The word at 8 * (i + 1) bytes below %rsp when the pushes began at word `from`. */
export function word(i: number, below: number[], from: number): Cell {
  const p = i - from;
  if (p < 0 || p > 3) return own(i, below);
  return { text: PUSHED[p], value: i < 2 ? below[i] : undefined, kind: i < 2 ? "lost" : "pushed" };
}

const cell = (c: Cell): string =>
  `<td class="rz-${c.kind}">${c.kind === "pushed" || c.kind === "lost" ? (c.text.startsWith("%") ? `<code>${c.text}</code>` : c.text) : c.text && `<code>${c.text}</code>`}${c.value === undefined ? "" : ` <small>= ${count(c.value)}</small>`}</td>`;

export function render(): string {
  const { before, nop5, nop10 } = data;
  const line = (i: number): string => {
    const mark = i < 16 ? ' class="rz-zone"' : "";
    return `<tr${mark}><th scope="row">−${8 * (i + 1)}</th>${cell(own(i, before.below))}${cell(word(i, nop5.below, 0))}${cell(word(i, nop10.below, 16))}</tr>`;
  };
  return `<table><thead><tr><th scope="col"><code>%rsp</code></th><th scope="col">Before the <code>nop</code></th><th scope="col">6.18 to 7.2,<br>5-byte <code>nop</code></th><th scope="col">7.3 and later,<br>10-byte <code>nop</code></th></tr></thead><tbody>
${[0, 1, 2, 3].map(line).join("")}<tr class="rz-zone rz-gap"><th scope="row">⋮</th><td colspan="3">red zone, 128 bytes that belong to <code>add()</code></td></tr>${[16, 17, 18, 19].map(line).join("")}</tbody><tfoot><tr><th scope="row"><code>a + b</code></th><td>${count(before.sum)}</td><td class="rz-lost">${count(nop5.sum)}</td><td>${count(nop10.sum)}</td></tr></tfoot></table>`;
}
