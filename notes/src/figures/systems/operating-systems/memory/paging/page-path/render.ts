// Markup of the page walk: one strip per table, with the slot this address
// picks spread out into the strip below it.

import { count, esc } from "#lib/format.ts";
import type { Mapping } from "../process.ts";
import { MAPPINGS } from "../process.ts";
import { MALLOC, groups, hex, parse, walk, type Walk } from "./model.ts";

const EACH = ["", "4 KiB", "2 MiB", "1 GiB", "512 GiB"];
const NTH = ["", "first", "second", "third", "fourth"];
const FAN = `preserveAspectRatio="none" aria-hidden="true" focusable="false"`;

const fan = (from: number, to: number, stopped = false): string =>
  `<svg class="pp-fan${stopped ? " pp-cut" : ""}" viewBox="0 0 512 10" ${FAN}><path d="${stopped ? `M${from} 0H${to}L${(from + to) / 2} 5Z` : `M${from} 0H${to}L512 10H0Z`}"/></svg>`;

/** Slots in use as few wide bars, so a full table isn't 512 elements. */
function marks(used: number[]): string {
  const runs: [number, number][] = [];
  for (const u of [...used].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && last[1] === u) last[1]++;
    else runs.push([u, u + 1]);
  }
  return runs.map(([a, b]) => `<rect x="${a}" y="0" width="${b - a}" height="10"/>`).join("");
}

interface Row {
  digits: string;
  fan: string;
  caption: string;
  word: string;
  strip: string;
  /** For the slider: which level it moves, how far, where it stands. */
  level?: number;
  max?: number;
  now?: number;
  state: string;
}

function rows(w: Walk): Row[] {
  const g = groups(w.va);
  const out: Row[] = [];
  let above = "";
  for (let i = 0; i < 4; i++) {
    const level = 4 - i;
    const s = w.steps[i];
    if (!s) break;
    const bad = w.end !== "page" && i === w.steps.length - 1;
    const word = s.entry === null ? "not recorded" : s.entry ? hex(s.entry) : "empty";
    out.push({
      digits: g[i],
      fan: above,
      caption: `slot ${s.slot}<span class="pp-each"> of 512, ${EACH[level]} each</span>`,
      word,
      strip: `<svg viewBox="0 0 512 10" ${FAN}>${marks(s.used)}</svg>${level === 4 ? '<span class="pp-kernel">kernel</span>' : ""}<i class="pp-at${bad ? " pp-bad" : ""}" style="left:${(((s.slot + 0.5) / 512) * 100).toFixed(2)}%"></i>`,
      level,
      max: 511,
      now: s.slot,
      state: "table",
    });
    above = fan(s.slot, s.slot + 1, bad);
  }
  const read = w.steps.length;
  if (w.end === "page") {
    const byte = Number(w.va & BigInt(w.size - 1));
    out.push({
      digits: g.slice(read).join(" "),
      fan: above,
      caption: `byte ${count(byte)}<span class="pp-each"> of ${count(w.size)}</span>`,
      word: `frame ${hex(BigInt(w.frame))}`,
      strip: `<i class="pp-at" style="left:${((byte / w.size) * 100).toFixed(2)}%"></i>`,
      level: 0,
      max: w.size - 1,
      now: byte,
      state: "page",
    });
    above = "";
  }
  while (out.length < 5) {
    const i = out.length;
    const spare = w.end === "page";
    out.push({ digits: spare ? "" : g[i], fan: above, caption: spare ? "" : w.end === "kernel" ? "not recorded" : i < 4 ? "no table to read" : "no page", word: "", strip: "", state: spare ? "spare" : "none" });
    above = "";
  }
  return out;
}

export function rowsHtml(w: Walk, live: boolean): string {
  return rows(w)
    .map((r, i) => {
      const names = ["top table", "second table", "third table", "last table"];
      const slider = r.level === undefined ? "" : ` role="slider"${live ? ' tabindex="0"' : ""} data-level="${r.level}" aria-label="${r.level ? `Slot in the ${names[4 - r.level]}` : "Byte in the page"}" aria-valuemin="0" aria-valuemax="${r.max}" aria-valuenow="${r.now}" aria-valuetext="${r.level ? `slot ${r.now}: ${r.word}` : `byte ${r.now}`}"`;
      return `<div class="pp-row pp-${r.state}"><div class="pp-gap">${r.fan}<span class="pp-cap">${r.caption}</span><code>${r.word}</code></div><code class="pp-digits">${r.digits}</code><div class="pp-strip"${slider} data-row="${i}">${r.strip}</div></div>`;
    })
    .join("");
}

const NAMED: Record<string, string> = {
  "libc.so.6": "the C library",
  "ld-linux-x86-64.so.2": "the dynamic linker",
  dump_tables: "the program itself",
  "": "memory allocated by the program or its libraries",
  "[heap]": "the heap",
  "[stack]": "the stack",
  "huge page": "memory in a 2 MiB page",
  "only read": "allocated memory that has been read and never written",
  "never touched": "memory that was allocated and never touched",
  "no access": "a page whose permissions were all taken away",
};
const named = (m: Mapping): string => NAMED[m.name] ?? (m.name.startsWith("[v") ? "a page the kernel maps into every program" : "another library");

/** True just under the stack, where the kernel lets it grow. */
const underStack = (va: bigint): boolean => {
  const s = MAPPINGS.find((m) => m.name === "[stack]")!;
  return va < s.start && va >= s.end - (8n << 20n);
};

export function resultHtml(w: Walk): string {
  const m = w.mapping;
  if (w.end === "malformed") return `<b>Rejected before the first read.</b> Bits 48 to 63 do not repeat bit 47.`;
  if (w.end === "kernel") return `<b>This address is in the kernel's half.</b> A program may not use these entries, and they weren't recorded.`;
  if (w.end === "refused") return `<b>Page fault at the fourth read.</b> The slot isn't empty, but the lowest bit of its entry, <em>present</em>, is 0. This is ${named(m!)}, and the program gets a segmentation fault.`;
  if (w.end === "empty") {
    const why = m?.name.startsWith("[vv") ? "The kernel maps a few pages into every program here, and may have left this one empty." : m ? `This address is in ${named(m)}, so the kernel would fill in the missing entries and run the instruction again.` : underStack(w.va) ? "This address is just below the stack, so the kernel would let the stack grow down to it." : "The process has nothing mapped at this address, so it gets a segmentation fault.";
    return `<b>Page fault at the ${NTH[w.steps.length]} read.</b> ${why}`;
  }
  const may = w.write ? "read and write it" : w.exec ? "read it and run it" : "only read it";
  // The entry forbids what the mapping allows: the kernel changes the entry on the first write.
  if (!w.write && m!.perms[1] === "w") return `<b>Found in ${w.steps.length} reads,</b> at physical address <code>${hex(w.physical)}</code>. This is ${named(m!)}. The entry allows only reading. The program may write here too, so its first write would fault, and the kernel would give the page its own frame.`;
  return `<b>Found in ${w.steps.length} reads,</b> at physical address <code>${hex(w.physical)}</code>. This is ${named(m!)}. The program may ${may}.`;
}

export function render(): string {
  const w = walk(MALLOC);
  return `<form class="pp-ask" data-part="form"><label>Address <input name="address" type="text" value="${esc(hex(MALLOC))}" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="60" disabled></label><button type="button" data-part="random" disabled>random address</button></form>
<div class="pp-rows" data-part="rows">${rowsHtml(w, false)}</div>
<p class="pp-result" data-part="result" aria-live="polite">${resultHtml(w)}</p>
<p class="pp-key">Each strip is a table of 512 slots, filled in where a slot is in use. The blue digits are the slot in octal. Drag along one to pick another slot, or type an address in hex or octal.</p>`;
}

export { MALLOC, hex, parse, walk };
