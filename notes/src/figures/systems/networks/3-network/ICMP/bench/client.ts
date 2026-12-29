// Browser side of the probe bench: the form sends one probe at a time, a
// phrase in the text may send several.

import { define, enable, part } from "#lib/figure.ts";
import { OPENING, learn, parse, send, type Kind, type Probe, type Shot } from "./model.ts";
import { bracketText, logHtml, marksHtml, nodesHtml, saidHtml, shotHtml } from "./render.ts";

define("icmp-bench", (root) => {
  const form = part<HTMLFormElement>(root, "form");
  const size = part<HTMLInputElement>(root, "size");
  const df = part<HTMLInputElement>(root, "df");
  const radios = (name: string) => [...form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
  const chosen = (name: string) => radios(name).find((r) => r.checked)!.value;
  let shots: Shot[] = parse(OPENING).map(send);

  const read = (): Probe => ({ kind: chosen("kind") as Kind, ttl: Number(chosen("ttl")), size: Number(size.value), df: df.checked, quiet: chosen("path") === "b" });
  const show = (p: Probe) => {
    for (const [name, value] of [["kind", p.kind], ["ttl", p.ttl], ["path", p.quiet ? "b" : "a"]] as const) for (const r of radios(name)) r.checked = r.value === `${value}`;
    size.value = String(p.size);
    df.checked = p.df;
    label();
  };
  const label = () => {
    part(root, "bytes").textContent = `${Number(size.value).toLocaleString("en-US")} bytes`;
    size.setAttribute("aria-valuetext", part(root, "bytes").textContent!);
  };
  const draw = () => {
    const shot = shots.at(-1) ?? null;
    const known = learn(shots);
    part(root, "nodes").innerHTML = nodesHtml(known, shot);
    // New elements each time, so that the probe flies again.
    part(root, "shot").innerHTML = shotHtml(shot);
    part(root, "said").innerHTML = saidHtml(shot);
    part(root, "marks").innerHTML = marksHtml(known);
    part(root, "bracket").textContent = bracketText(known, shot?.probe);
    part(root, "log").innerHTML = logHtml(shots);
  };

  enable(root);
  label();
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    root.classList.add("ib-live");
    shots.push(send(read()));
    draw();
  });
  size.addEventListener("input", label);
  // The other path is another path: what was learned about this one is no use there.
  for (const r of radios("path")) {
    r.addEventListener("change", () => {
      root.classList.add("ib-live");
      shots = [send(read())];
      draw();
    });
  }
  return {
    apply(state) {
      const probes = parse(state);
      root.classList.add("ib-live");
      shots = probes.map(send);
      show(probes.at(-1)!);
      draw();
    },
  };
});
