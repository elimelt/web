// Browser side: a changed mark redraws the tree; a phrase in the text sets the marks.
import { define, enable, part } from "#lib/figure.ts";
import { key, parse, verdict } from "./model.ts";
import { tree } from "./render.ts";

define("caps-handover", (root) => {
  const radios = (name: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="${root.id}-${name}"]`)];
  const nnp = part<HTMLInputElement>(root, "nnp");
  const list = part(root, "tree");
  const said = part(root, "verdict");
  const picked = (name: string) => radios(name).find((r) => r.checked)?.value;
  const draw = () => {
    const s = parse(`${picked("launcher")}/${picked("file")}/${nnp.checked ? 1 : 0}`);
    if (!s) return;
    list.innerHTML = tree(s);
    list.dataset.state = key(s);
    said.textContent = verdict(s);
  };
  enable(root);
  root.addEventListener("change", draw);
  draw();
  return {
    /** A state is "ambient/plain/1": launcher, file, no_new_privs. */
    apply: (text) => {
      const s = parse(text);
      if (!s) return;
      for (const r of radios("launcher")) r.checked = r.value === s.launcher;
      for (const r of radios("file")) r.checked = r.value === s.file;
      nnp.checked = s.nnp;
      draw();
    },
  };
});
