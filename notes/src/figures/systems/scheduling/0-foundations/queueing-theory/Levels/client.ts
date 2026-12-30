import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { LENGTHS, LOADS, ROWS, START, type State } from "./model.ts";
import { ROW, TOP, cutPlace, go, loadText, plot, readout } from "./render.ts";

define("queue-levels", (root) => {
  const svg = part(root, "svg") as unknown as SVGSVGElement;
  const cut = part(root, "cut");
  const load = part<HTMLInputElement>(root, "load");
  const length = part<HTMLInputElement>(root, "length");
  const servers = [...root.querySelectorAll<HTMLInputElement>('[name="servers"]')];
  // Radio groups are shared by name across the page.
  let s: State = { ...START };
  let run = go(s);
  let ran = "";
  let held = false;

  const draw = eachFrame(() => {
    const key = `${s.load} ${s.servers} ${s.length}`;
    if (key !== ran) run = go(s);
    ran = key;
    part(root, "plot").innerHTML = plot(s, run);
    part(root, "read").innerHTML = readout(s, run);
    cut.setAttribute("transform", cutPlace(s));
    cut.setAttribute("aria-valuenow", String(s.line));
    cut.setAttribute("aria-valuetext", `between ${s.line} and ${s.line + 1}`);
    load.value = String(LOADS.indexOf(s.load));
    length.value = String(LENGTHS.indexOf(s.length));
    part<HTMLOutputElement>(root, "load-out").value = loadText(s);
    part<HTMLOutputElement>(root, "length-out").value = count(s.length);
    load.setAttribute("aria-valuetext", loadText(s));
    length.setAttribute("aria-valuetext", count(s.length));
    for (const r of servers) r.checked = Number(r.value) === s.servers;
  });
  const set = (next: Partial<State>) => {
    s = { ...s, ...next };
    s.line = Math.min(ROWS - 3, Math.max(0, s.line));
    draw();
  };

  load.addEventListener("input", () => set({ load: LOADS[Number(load.value)] }));
  length.addEventListener("input", () => set({ length: LENGTHS[Number(length.value)] }));
  for (const r of servers) r.addEventListener("change", () => set({ servers: Number(r.value) }));
  svg.addEventListener("pointerdown", (event) => {
    if (!(event.target as Element).closest("[data-part=cut]") || event.button) return;
    event.preventDefault();
    held = true;
    cut.focus({ preventScroll: true });
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", (event) => {
    if (!held) return;
    const box = svg.getBoundingClientRect();
    if (!box.width) return;
    const y = ((event.clientY - box.top) / box.width) * 360;
    const line = Math.round(ROWS - 1 - (y - TOP) / ROW);
    if (line !== s.line) set({ line });
  });
  for (const end of ["pointerup", "pointercancel"] as const) svg.addEventListener(end, () => void (held = false));
  cut.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    set({ line: s.line + step });
  });
  enable(root);
  return {
    /** "load servers arrivals line" */
    apply(state) {
      const [l, c, n, line] = state.split(" ").map(Number);
      set({ load: l, servers: c, length: n, line });
    },
  };
});
