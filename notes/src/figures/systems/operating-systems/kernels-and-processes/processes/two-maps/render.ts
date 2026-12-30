// One process's memory before and after exec: the regions from high to low
// addresses, with the address of one thing in each. Not to scale.

import DATA from "./data.json" with { type: "json" };

const { before, after } = DATA;
type Place = "stack" | "library" | "heap" | "data" | "handler";
interface Region { name: string; holds: string; at?: Place; cls: string }

const REGIONS: Region[] = [
  { name: "kernel", holds: "not accessible", cls: "tm-kernel" },
  { name: "stack ↓", holds: "a local variable", at: "stack", cls: "tm-tall" },
  { name: "", holds: "", cls: "tm-gap" },
  { name: "libraries, mapped files", holds: "printf", at: "library", cls: "" },
  { name: "", holds: "", cls: "tm-gap" },
  { name: "heap ↑", holds: "malloc(100)", at: "heap", cls: "tm-tall" },
  { name: "data", holds: "a global variable", at: "data", cls: "" },
  { name: "code", holds: "the signal handler", at: "handler", cls: "tm-code" },
  { name: "", holds: "", cls: "tm-gap" },
  { name: "never mapped", holds: "address 0", cls: "tm-null" },
];

const cell = (at: string): string => `<span class="tm-0x">0x</span>${at.slice(2)}`;

export function render(): string {
  const rows = REGIONS.map((r) => {
    if (r.cls === "tm-gap") return `<tr class="tm-gap" aria-hidden="true"><td></td><td class="tm-box"></td><td></td></tr>`;
    return `<tr class="${r.cls}"><td>${r.at ? cell(before[r.at]) : ""}</td><th scope="row" class="tm-box">${r.name}<small>${r.holds}</small></th><td>${r.at ? cell(after[r.at]) : ""}</td></tr>`;
  });
  return `<table>
<thead><tr><th scope="col">Before <code>exec</code></th><th scope="col">Process ${before.pid}</th><th scope="col">After <code>exec</code></th></tr></thead>
<tbody>${rows.join("\n")}</tbody>
</table>`;
}
