import { define, enable, part } from "#lib/figure.ts";
import { NAMES, type Mode, type State } from "./model.ts";
import { OPENING, afterHtml, legendHtml, marksHtml, nextHtml, verdictHtml } from "./render.ts";

define("cores-leave", (root) => {
  let s: State = { ...OPENING };
  const servers = [...root.querySelectorAll<HTMLButtonElement>('button[name="gone"]')];
  const modes = [...root.querySelectorAll<HTMLInputElement>('input[name="mode"]')];
  const draw = () => {
    for (const b of servers) b.setAttribute("aria-pressed", String(Number(b.value) === s.gone));
    for (const m of modes) m.checked = m.value === s.mode;
    part(root, "marks").innerHTML = marksHtml(s);
    part(root, "next").textContent = nextHtml(s);
    part(root, "after").innerHTML = afterHtml(s);
    part(root, "legend").innerHTML = legendHtml(s);
    part(root, "verdict").innerHTML = verdictHtml(s);
  };
  for (const b of servers) b.addEventListener("click", () => { s = { ...s, gone: Number(b.value) }; draw(); });
  for (const m of modes) m.addEventListener("change", () => { s = { ...s, mode: m.value as Mode }; draw(); });
  enable(root);
  draw();
  // "udp D": the kind of flow and the server that leaves
  return { apply: (state) => { const [mode, name] = state.split(" "); s = { mode: mode as Mode, gone: NAMES.indexOf(name) }; draw(); } };
});
