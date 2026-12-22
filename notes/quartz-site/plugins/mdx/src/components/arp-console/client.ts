// Browser side of the ARP console: runs typed or picked commands on the
// simulated LAN and redraws the bus, the tables and the log.

import { enableControls, lookup } from "../../shared/dom";
import { busSvg, DEFAULT_SCRIPT, exec, logHtml, start, tablesHtml } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.arp-console");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const form = figure.querySelector<HTMLFormElement>("form")!;
  const cmd = input("cmd");
  const script = figure.dataset.script ?? DEFAULT_SCRIPT;
  let sim = start(script);
  const history: string[] = [];
  let back = 0;

  const draw = () => {
    part("bus").innerHTML = busSvg(sim.lan, sim.frames);
    part("tables").innerHTML = tablesHtml(sim.lan);
    const log = part("log");
    log.innerHTML = logHtml(sim.log);
    log.scrollTop = log.scrollHeight;
  };
  const run = (line: string) => {
    if (!line.trim()) return;
    sim.frames = exec(sim.lan, sim.log, line);
    history.push(line.trim());
    back = 0;
    draw();
  };

  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    run(cmd.value);
    cmd.value = "";
  };
  const onClick = (event: MouseEvent) => {
    const b = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.cmd) run(b.dataset.cmd);
    else if (b.name === "reset") {
      sim = start(script);
      draw();
    }
  };
  const onKey = (event: KeyboardEvent) => {
    // Up and down walk the command history, as in a shell.
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    if (!history.length) return;
    event.preventDefault();
    back = Math.max(0, Math.min(history.length, back + (event.key === "ArrowUp" ? 1 : -1)));
    cmd.value = back ? history[history.length - back] : "";
  };

  form.addEventListener("submit", onSubmit);
  figure.addEventListener("click", onClick);
  cmd.addEventListener("keydown", onKey);
  enableControls(figure);
  part("log").scrollTop = part("log").scrollHeight;

  return () => {
    form.removeEventListener("submit", onSubmit);
    figure.removeEventListener("click", onClick);
    cmd.removeEventListener("keydown", onKey);
  };
}
