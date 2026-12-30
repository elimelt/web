// Namespaces drawn inside the ones that made them, with the callers in them.
import { esc } from "#lib/format.ts";
import { ask, CALLERS, caller, NAMESPACES, type Ns } from "./model.ts";

export function answer(key: string, ns: Ns): string {
  const a = ask(caller(key), ns);
  return `<b class="${a.yes ? "yes" : "no"}">${a.yes ? "yes" : "no"}:</b> ${esc(a.why)}`;
}

export function render(key: string): string {
  const box = (ns: Ns, inside = ""): string => {
    const n = NAMESPACES[ns];
    const who = CALLERS.filter((c) => c.ns === ns)
      .map((c) => `<button type="button" data-caller="${c.key}" aria-pressed="${c.key === key}" disabled>${esc(c.label)}</button>`)
      .join("");
    return `<div class="ns ${ns}"><p class="name"><b>${n.name}</b> ${n.by}</p><div class="who">${who}</div><p class="answer" data-ns="${ns}">${answer(key, ns)}</p>${inside}</div>`;
  };
  return `<div aria-live="polite">${box("host", `<div class="made">${box("yours", box("inner"))}${box("theirs")}</div>`)}</div>`;
}
