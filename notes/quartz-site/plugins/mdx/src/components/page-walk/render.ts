// Markup for the page-walk figure. The build renders the preset's complete
// walk with the controls disabled; the client redraws the same parts from
// these functions when the reader picks an address or steps through a walk.

import { esc } from "../../shared/format";
import { buildTables, hex, indexAt, presetKey, presets, sizeLabel, walk, A, ADDR, D, P, PS, RW, US, XD, type Walk } from "./model";

export interface Props {
  preset?: unknown;
}

const FIELDS = [
  { level: 4, name: "PML4", hi: 47, lo: 39 },
  { level: 3, name: "PDPT", hi: 38, lo: 30 },
  { level: 2, name: "PD", hi: 29, lo: 21 },
  { level: 1, name: "PT", hi: 20, lo: 12 },
];

const bin = (v: number, n: number) => v.toString(2).padStart(n, "0");

/** The address split into its sign extension, four 9-bit indices and the page offset. */
export function bits(w: Walk): string {
  const va = w.va;
  const leafLevel = w.outcome === "page" ? w.steps[w.steps.length - 1].level : 0;
  const sign = Number((va >> 48n) & 0xffffn);
  const cells = [
    `<div class="pw-field pw-sign${w.canonical ? "" : " pw-bad"}"><span class="pw-fname">63–48</span><code>${sign.toString(16).padStart(4, "0")}</code><span class="pw-fidx">${w.canonical ? "copies bit 47" : "≠ bit 47"}</span></div>`,
  ];
  for (const f of FIELDS) {
    const idx = indexAt(va, f.level);
    const inOffset = f.level < leafLevel;
    cells.push(
      `<div class="pw-field pw-l${f.level}${inOffset ? " pw-in-off" : ""}"><span class="pw-fname">${inOffset ? "offset" : f.name} ${f.hi}–${f.lo}</span><code>${bin(idx, 9)}</code><span class="pw-fidx">${inOffset ? "&nbsp;" : `index ${idx}`}</span></div>`,
    );
  }
  const off = Number(va & 0xfffn);
  cells.push(
    `<div class="pw-field pw-off"><span class="pw-fname">offset 11–0</span><code>${off.toString(16).padStart(3, "0")}</code><span class="pw-fidx">hex</span></div>`,
  );
  return cells.join("");
}

const FLAGS: [string, bigint][] = [
  ["P", P],
  ["R/W", RW],
  ["U/S", US],
  ["A", A],
  ["D", D],
  ["PS", PS],
  ["XD", XD],
];

/** One card per level; levels the walk has not reached (or did not need) are dimmed. */
export function levels(w: Walk, revealed: number): string {
  if (w.outcome === "gp" || w.outcome === "kernel") {
    return `<li class="pw-none">${
      w.outcome === "gp"
        ? "No walk: the processor checks the address is canonical before it reads CR3."
        : "No walk shown: the snapshot holds only the user half of the table."
    }</li>`;
  }
  return [4, 3, 2, 1]
    .map((level, i) => {
      const s = w.steps.find((x) => x.level === level);
      const name = ["", "PT", "PD", "PDPT", "PML4"][level];
      if (i >= revealed && (s || revealed < w.steps.length)) {
        return `<li class="pw-level pw-l${level} pw-pending"><div class="pw-lhead"><b>${name}</b><span>index ${indexAt(w.va, level)}</span></div><div class="pw-lbody">&nbsp;</div></li>`;
      }
      if (!s) {
        return `<li class="pw-level pw-l${level} pw-skip"><div class="pw-lhead"><b>${name}</b><span>not read</span></div></li>`;
      }
      // Bit 7 is PS in a PD or PDPT entry and the PAT memory-type bit in a PT entry.
      const chips = FLAGS.map(([name, bit]) => {
        const label = level === 1 && name === "PS" ? "PAT" : name;
        const on = (s.entry & bit) !== 0n;
        return `<span class="pw-chip${on ? " pw-on" : ""}" title="${label} = ${on ? 1 : 0}">${label}</span>`;
      }).join("");
      let meaning: string;
      if (s.role === "fault") meaning = `P = 0: the walk stops with a page fault`;
      else if (s.role === "leaf") {
        const frame = hex(s.entry & ADDR & ~((1n << BigInt(12 + 9 * (level - 1))) - 1n));
        meaning = `${level === 1 ? "" : "PS = 1: "}maps a ${sizeLabel(s.pageSize!)} page at frame ${frame}`;
      } else meaning = `next table at ${hex(s.entry & ADDR)}`;
      return `<li class="pw-level pw-l${level} pw-${s.role}">
<div class="pw-lhead"><b>${name}</b><span>index ${s.index}</span></div>
<div class="pw-lbody">
<div class="pw-addr">entry at <code>${hex(s.table << 12n)} + 8 × ${s.index} = ${hex(s.entryAddr)}</code></div>
<div class="pw-entry"><code>${hex(s.entry, 16)}</code><span class="pw-chips">${chips}</span></div>
<div class="pw-mean">${esc(meaning)}</div>
</div></li>`;
    })
    .join("");
}

const yes = (b: boolean | undefined) => (b ? "yes" : "no");

export function result(w: Walk, revealed: number): { text: string; tone: string } {
  const where = w.vma ? `${w.vma.name}, ${w.vma.perms}` : "";
  if (w.outcome === "gp") {
    return {
      text: "Bits 63–48 are not copies of bit 47, so the address is non-canonical. The access raises a general-protection exception (#GP), not a page fault.",
      tone: "bad",
    };
  }
  if (w.outcome === "kernel") {
    return {
      text: "A canonical upper-half address. PML4 entries 256–511 map the kernel and have U/S = 0, so a user-mode access faults.",
      tone: "bad",
    };
  }
  if (revealed < w.steps.length) return { text: `Read ${revealed} of ${w.steps.length} entries so far.`, tone: "" };
  if (w.outcome === "fault") {
    const lvl = ["", "PT", "PD", "PDPT", "PML4"][w.faultLevel!];
    const why = w.vma
      ? `The address lies in a mapping (${where}), so the kernel's fault handler fills in the missing entries and the instruction runs again.`
      : "No mapping covers the address, so the kernel sends the process SIGSEGV.";
    return { text: `Page fault: the ${lvl} entry has P = 0, after ${w.steps.length} of 4 reads. ${why}`, tone: "bad" };
  }
  const off = w.va & ((1n << BigInt(w.offsetBits!)) - 1n);
  const strict =
    w.vma && w.vma.perms[1] === "w" && !w.write ? " Writes fault although the mapping allows them: the kernel copies or allocates the page on the first write." : "";
  return {
    text: `Physical address ${hex(w.pa!)} = frame ${hex(w.frame!)} + offset ${hex(off)} (${sizeLabel(w.pageSize!)} page, ${w.steps.length} reads). User read: ${yes(w.user)}, write: ${yes(w.write)}, execute: ${yes(w.exec)}.${strict}${where ? ` Mapping: ${where}.` : ""}`,
    tone: "good",
  };
}

export function caption(): string {
  return "A page walk on x86-64 with 4-level paging. The page table is rebuilt from a process recorded on a Linux 6.18 guest: the frame numbers, page sizes and permissions of its leaves come from /proc/self/pagemap. The frames holding the four levels of tables cannot be read from user space, so the figure numbers them from 0x1000000 up, and the 1 GiB page is added by the figure because the guest could not reserve one. Pick an example or type an address in hex.";
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const all = presets();
  const p = all.find((x) => x.key === key)!;
  const w = walk(buildTables(), p.va);
  const r = result(w, 4);
  const options =
    all.map((x) => `<option value="${x.key}"${x.key === key ? " selected" : ""}>${esc(x.label)}</option>`).join("") +
    `<option value="typed" hidden>Typed address</option>`;
  return `<figure class="pw" data-preset="${key}" aria-label="x86-64 page walk">
<div class="pw-controls">
<label class="pw-in"><span>Address</span><input name="addr" type="text" value="${hex(p.va)}" spellcheck="false" autocomplete="off" inputmode="text" aria-label="Virtual address in hex" disabled></label>
<select name="preset" aria-label="Example address" disabled>${options}</select>
<button type="button" name="step" disabled>Step through</button>
</div>
<div class="pw-bits" data-part="bits">${bits(w)}</div>
<ol class="pw-levels" data-part="levels">${levels(w, 4)}</ol>
<p class="pw-result" data-part="result" data-tone="${r.tone}" aria-live="polite">${esc(r.text)}</p>
<figcaption>${esc(caption())}</figcaption>
</figure>`;
}
