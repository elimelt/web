// Browser side of the descriptor-table lab: the buttons on each process box
// run system calls through the model, and the diagram is redrawn after each.

import { enableControls, lookup } from "../../shared/dom";
import { opening, type Call, type State } from "./model";
import { WRITE_BYTES, act, diagrams, initialUi, type Ui } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fd-table-lab");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const diagram = part("diagram");
  const msg = part("msg");
  const reset = button("reset");
  let state: State = opening();
  let ui: Ui = initialUi();

  const visible = () =>
    [...diagram.querySelectorAll<SVGSVGElement>("svg")].find((el) => el.getBoundingClientRect().width > 0) ?? diagram.querySelector("svg")!;

  const draw = (focusKey?: string | null) => {
    diagram.innerHTML = diagrams(state, ui, true);
    msg.textContent = ui.message;
    if (focusKey) {
      const svg = visible();
      const el =
        svg.querySelector<SVGGElement>(`[data-key="${CSS.escape(focusKey)}"][tabindex="0"]`) ??
        svg.querySelector<SVGGElement>(`.fdl-slot[data-key^="${focusKey.split(":")[0]}:slot:"][tabindex="0"]`) ??
        svg.querySelector<SVGGElement>('[tabindex="0"]');
      el?.focus();
    }
  };

  const run = (key: string) => {
    const [pidText, what, arg] = key.split(":");
    const pid = Number(pidText);
    if (what === "slot") {
      ui = { ...ui, sel: { ...ui.sel, [pid]: Number(arg) }, active: pid };
      draw(key);
      return;
    }
    const fd = ui.sel[pid] ?? 3;
    const call: Call | null =
      what === "open" ? { op: "open", path: arg } :
      what === "fork" ? { op: "fork" } :
      what === "exit" ? { op: "exit" } :
      what === "dup" ? { op: "dup", fd } :
      what === "close" ? { op: "close", fd } :
      what === "write" ? { op: "write", fd, n: WRITE_BYTES } :
      what === "lseek" ? { op: "lseek", fd, off: 0 } : null;
    if (!call) return;
    const next = act(state, ui, pid, call);
    state = next.state;
    ui = next.ui;
    // Keep focus on the button pressed, or on the new process after a fork or exit.
    const focus = call.op === "fork" || call.op === "exit" ? `${ui.active}:slot:${ui.sel[ui.active] ?? 3}` : key;
    draw(focus);
  };

  const target = (event: Event) => (event.target as Element).closest<SVGGElement>(".fdl-chip, .fdl-slot");

  const onClick = (event: MouseEvent) => {
    const g = target(event);
    if (!g || g.getAttribute("aria-disabled") === "true") return;
    run(g.dataset.key!);
  };

  const onKey = (event: KeyboardEvent) => {
    const g = target(event);
    if (!g) return;
    const key = g.dataset.key!;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (g.getAttribute("aria-disabled") !== "true") run(key);
    } else if (g.classList.contains("fdl-slot") && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const [pid, , fd] = key.split(":");
      const slots = [...g.parentElement!.querySelectorAll<SVGGElement>(`.fdl-slot[data-key^="${pid}:slot:"]`)];
      const n = Number(fd) + (event.key === "ArrowUp" ? -1 : 1);
      if (n >= 0 && n < slots.length) run(`${pid}:slot:${n}`);
    }
  };

  const onReset = () => {
    state = opening();
    ui = initialUi();
    draw();
  };

  diagram.addEventListener("click", onClick);
  diagram.addEventListener("keydown", onKey);
  reset.addEventListener("click", onReset);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    diagram.removeEventListener("click", onClick);
    diagram.removeEventListener("keydown", onKey);
    reset.removeEventListener("click", onReset);
  };
}
