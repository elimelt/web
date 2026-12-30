// Browser side: every edit to the file or the traffic counts the bytes again,
// and pointing at a line shows which bytes that line sets the size of.

import { define, enable, part } from "#lib/figure.ts";
import { SIZES, parse, problem, type Config, type Key, type Traffic } from "./model.ts";
import { memory, now, show } from "./render.ts";

define("config-file", (root) => {
  let { config, traffic } = parse("");
  const opening = JSON.stringify([config, traffic]);
  const inputs = [...root.querySelectorAll<HTMLInputElement>("input")];
  const out = part(root, "memory");
  const said = part(root, "problem");
  const reset = part<HTMLButtonElement>(root, "reset");

  const point = (el?: Element | null) => {
    const key = el?.closest<HTMLElement>("[data-key]")?.dataset.key;
    const parts = key ? SIZES[key as Key] : null;
    for (const p of out.querySelectorAll<HTMLElement>("[data-of]")) p.classList.toggle("cf-dim", !!parts && !parts.includes(p.dataset.of as never));
  };

  const draw = () => {
    for (const el of root.querySelectorAll<HTMLElement>(".cf-line")) {
      const key = el.dataset.key as Key;
      el.classList.toggle("cf-changed", key in config && config[key] !== parse("").config[key]);
    }
    part(root, "torch_dtype").textContent = `"${config.torch_dtype}"`;
    part(root, "tie_word_embeddings").textContent = `${config.tie_word_embeddings}`;
    const wrong = problem(config, traffic);
    said.textContent = wrong ?? "";
    root.classList.toggle("cf-stale", !!wrong);
    if (!wrong) {
      out.innerHTML = memory(config, traffic);
      part(root, "now").innerHTML = now(config, traffic);
    }
    reset.hidden = JSON.stringify([config, traffic]) === opening;
    const at = root.contains(document.activeElement) ? document.activeElement : null;
    point(root.querySelector(".cf-line:hover") ?? at);
  };

  const store = (name: string): Record<string, number> => (name in traffic ? traffic : config) as unknown as Record<string, number>;
  const put = (input: HTMLInputElement, text: string) => {
    input.value = text;
    input.style.setProperty("--n", `${Math.max(1, text.length)}`);
  };
  const fill = (name?: string) => {
    for (const i of inputs) if (!name || i.name === name) put(i, i.name in traffic ? `${traffic[i.name as keyof Traffic]}` : show(i.name as Key, config));
  };
  const set = (c: Config, t: Traffic) => {
    config = c;
    traffic = t;
    fill();
    draw();
  };

  root.addEventListener("input", (event) => {
    const i = event.target as HTMLInputElement;
    put(i, i.value);
    const text = i.value.replace(/[,_\s]/g, "");
    store(i.name)[i.name] = text === "" ? NaN : Number(text);
    draw();
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest("button");
    if (!b) return;
    if (b.name === "reset") {
      const at = parse("");
      set(at.config, at.traffic);
      inputs[0].focus();
    } else if (b.name === "torch_dtype") config.torch_dtype = config.torch_dtype === "bfloat16" ? "float32" : "bfloat16";
    else if (b.name === "tie_word_embeddings") config.tie_word_embeddings = !config.tie_word_embeddings;
    else if (b.dataset.for) {
      const name = b.dataset.for;
      const at = store(name);
      const next = at[name] * Number(b.dataset.step);
      // Half of one head or one layer is no model; leave the number as it is.
      if (Number.isFinite(next) && (Number.isInteger(next) || name === "rms_norm_eps" || name === "rope_theta")) at[name] = next;
      fill(name);
    }
    draw();
  });
  for (const type of ["pointerover", "focusin"]) root.addEventListener(type, (event) => point(event.target as Element));
  root.addEventListener("pointerleave", () => point(null));
  root.addEventListener("focusout", () => point(null));
  // The line of totals is for a phone, while the drawing is below the screen.
  new IntersectionObserver(([e]) => root.classList.toggle("cf-away", !e.isIntersecting), { rootMargin: "0px 0px -90px" }).observe(out);
  enable(root);
  return {
    apply(state) {
      const next = parse(state);
      set(next.config, next.traffic);
    },
    target: () => out,
  };
});
