import { GAPS, rows, search, type Gap, type Row } from "./model.ts";

const NAMES = ["flag[0]", "flag[1]", "turn"];

function slot(gap: Gap, on: boolean): string {
  const [, store, t] = gap.match(/(flag|turn)(\d)/)!;
  return `<button type="button" class="pf-gap" data-gap="${gap}" aria-pressed="${on}" aria-label="Fence in thread ${t}, after ${store === "flag" ? `flag[${t}] = 1` : "the store to turn"}"><span>${on ? "mfence" : "+ fence"}</span></button>`;
}

export function codeHtml(fences: ReadonlySet<Gap>): string {
  return [0, 1]
    .map((t) => {
      const o = 1 - t;
      const line = (s: string) => `<code>${s}</code>`;
      const [a, b] = [GAPS[t * 2], GAPS[t * 2 + 1]];
      return `<div class="pf-thread"><p>Thread ${t}</p>${line(`flag[${t}] = 1`)}${slot(a, fences.has(a))}${line(`turn = ${o}`)}${slot(b, fences.has(b))}${line(`while (flag[${o}] &amp;&amp;<br>  turn == ${o}) { }`)}${line('<i>/* inside */</i>')}</div>`;
    })
    .join("");
}

function cell(r: Row): string {
  const name = NAMES[r.place];
  switch (r.kind) {
    case "now":
      return `<code>${name} = ${r.value}</code>`;
    case "waits":
      return `<code>${name} = ${r.value}</code> <small>waits in its buffer</small>`;
    case "arrives":
      return `<small>its</small> <code>${name} = ${r.value}</code> <small>reaches memory</small>`;
    case "looks":
      return `<small>reads</small> <code>${name}</code> <small>as ${r.value}</small>`;
    case "enters":
      return `<small>reads</small> <code>${name}</code> <small>as ${r.value},</small> <b>enters</b>`;
  }
}

export function runHtml(fences: ReadonlySet<Gap>): string {
  const { states, run } = search(fences);
  if (!run) {
    return `<p class="pf-say"><b>Mutual exclusion holds.</b> None of the ${states} reachable states has both threads inside.</p>`;
  }
  const body = rows(run)
    .map((r) => {
      const wrote = r.kind === "now" || r.kind === "arrives" ? r.place : -1;
      const memory = r.memory.map((v, i) => `<td class="pf-m${i === wrote ? " pf-new" : ""}">${v}</td>`).join("");
      const text = cell(r);
      return `<tr class="pf-${r.kind}"><td>${r.thread === 0 ? text : ""}</td>${memory}<td>${r.thread === 1 ? text : ""}</td></tr>`;
    })
    .join("");
  return `<p class="pf-say"><b>Both threads enter.</b> The shortest such run, with the values in memory in the middle columns:</p>
<table><thead><tr><th scope="col">Thread 0</th><th scope="col" class="pf-m">flag<br>[0]</th><th scope="col" class="pf-m">flag<br>[1]</th><th scope="col" class="pf-m">turn</th><th scope="col">Thread 1</th></tr></thead><tbody>${body}</tbody></table>`;
}

export function render(): string {
  const none = new Set<Gap>();
  return `<div class="pf-code" data-part="code">${codeHtml(none)}</div><div class="pf-run" data-part="run" aria-live="polite">${runHtml(none)}</div>`;
}
