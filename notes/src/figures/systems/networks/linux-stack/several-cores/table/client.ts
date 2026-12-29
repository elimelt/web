import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { CORES, defaultTable, moveEntry, opening, parseEnd } from "./model.ts";
import { coresHtml, flowsHtml, moveHtml, sumHtml, tableHtml } from "./render.ts";

define("cores-table", (root) => {
  let s = opening();
  const from = part<HTMLInputElement>(root, "from");
  const load = part<HTMLInputElement>(root, "load");

  const draw = eachFrame(() => {
    const at = document.activeElement;
    const back = at instanceof HTMLButtonElement && root.contains(at) ? `button[name="${at.name}"][value="${at.value}"]` : "";
    part(root, "flows").innerHTML = flowsHtml(s);
    part(root, "table").innerHTML = tableHtml(s);
    part(root, "cores").innerHTML = coresHtml(s);
    part(root, "sum").innerHTML = sumHtml(s);
    part(root, "move").textContent = moveHtml(s.last);
    const f = s.flows[s.picked];
    part(root, "name").textContent = f.name;
    if (document.activeElement !== from) from.value = f.from;
    from.toggleAttribute("aria-invalid", !parseEnd(from.value));
    load.value = String(f.load);
    part(root, "size").textContent = `${f.load}%`;
    enable(root);
    if (back) root.querySelector<HTMLElement>(back)?.focus();
  });
  const change = (values: Partial<{ from: string; load: number }>) => {
    s = { ...s, last: null, flows: s.flows.map((f, i) => (i === s.picked ? { ...f, ...values } : f)) };
    draw();
  };

  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (b?.name === "flow") s = { ...s, picked: Number(b.value) };
    else if (b?.name === "entry") s = moveEntry(s, Number(b.value), (s.table[Number(b.value)] + 1) % CORES);
    else return;
    draw();
  });
  from.addEventListener("input", () => (parseEnd(from.value) ? change({ from: from.value.trim() }) : draw()));
  from.addEventListener("blur", draw);
  load.addEventListener("input", () => change({ load: Number(load.value) }));
  draw();

  const apply = (state: string) => {
    s = opening();
    if (state !== "opening") {
      // the table that does all the work, and then one flow outgrows a core
      s.table = defaultTable().map((c, i) => (i === 9 ? 2 : i === 5 ? 0 : c));
      if (state === "big") {
        s.table[14] = 3;
        s.flows[0].load = 130;
      }
    }
    draw();
  };
  return { apply, target: () => part(root, "table") };
});
