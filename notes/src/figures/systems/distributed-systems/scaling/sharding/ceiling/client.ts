import { define, enable, part } from "#lib/figure.ts";
import { plotHtml, saysHtml } from "./render.ts";

define("shard-ceiling", (root) => {
  const servers = part<HTMLInputElement>(root, "servers");
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  const draw = () => {
    const copies = Number(radios.find((r) => r.checked)?.value ?? 0);
    part(root, "plot").innerHTML = plotHtml(servers.valueAsNumber || Number(servers.value), copies);
    part(root, "says").innerHTML = saysHtml(Number(servers.value), copies);
  };
  enable(root);
  root.addEventListener("input", draw);
  root.addEventListener("change", draw);
  draw();
  return {
    /** "32 1": servers, and how many keys are copied. */
    apply(state) {
      const [n, copies] = state.split(" ");
      servers.value = n;
      for (const r of radios) r.checked = r.value === copies;
      draw();
    },
  };
});
