import { define, enable, part } from "#lib/figure.ts";
import { strip, verdict } from "./render.ts";

define("heap-gap", (root) => {
  const bar = part(root, "strip");
  const radios = [...root.querySelectorAll<HTMLInputElement>("input")];
  const apply = (value: string) => {
    for (const r of radios) r.checked = r.value === value;
    const freed = value ? Number(value) : null;
    bar.innerHTML = strip(freed);
    part(root, "verdict").innerHTML = verdict(freed);
  };
  root.addEventListener("change", (e) => apply((e.target as HTMLInputElement).value));
  // A block in the strip can be pressed too; the radio buttons serve the keyboard.
  bar.addEventListener("click", (e) => {
    const size = (e.target as HTMLElement).closest<HTMLElement>("[data-size]")?.dataset.size;
    if (size) apply(size);
  });
  enable(root);
  apply(radios.find((r) => r.checked)?.value ?? "");
  return { apply };
});
