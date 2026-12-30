// Browser side: a cell of the table, a radio or a phrase in the text chooses the sign-in to draw.
import { define, enable, part } from "#lib/figure.ts";
import { key, parse, verdict, type State } from "./model.ts";
import { lanes, showsBrowser } from "./render.ts";

define("rb-relay", (root) => {
  const drawn = part(root, "run");
  const said = part(root, "verdict");
  const browser = part(root, "browser");
  const cells = [...root.querySelectorAll<HTMLButtonElement>("button[data-do]")];
  const radios = [...browser.querySelectorAll<HTMLInputElement>("input")];
  const show = (s: State | null) => {
    if (!s) return;
    drawn.innerHTML = lanes(s);
    drawn.dataset.state = key(s);
    said.textContent = verdict(s);
    browser.hidden = !showsBrowser(s);
    for (const c of cells) c.setAttribute("aria-pressed", String(c.dataset.do === `${s.proof}/${s.place}`));
    for (const r of radios) r.checked = r.value === s.browser;
  };
  enable(root);
  for (const c of cells) c.addEventListener("click", () => show(parse(c.dataset.do!)));
  browser.addEventListener("change", () => show(parse(`passkey/between/${radios.find((r) => r.checked)!.value}`)));
  return { apply: (text) => show(parse(text)), target: () => drawn };
});
