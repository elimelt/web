// Browser side of the register bank conflict figure: the source register
// inputs and the banks × ports select drive the collector model; the bank
// tags, cycle counts, cycle grid and summary are redrawn, and the inputs are
// left in place so typing is not interrupted.

import { enableControls, frameScheduler } from "../../shared/dom";
import { CONFIGS, DEFAULT_STREAM, MAX_REG, type Config, type Instr } from "./model";
import { configKey, grid, initial, summary, tags } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rbc");
  if (!figure) return () => {};
  let cfg: Config = initial({ config: figure.dataset.config });
  const stream: Instr[] = DEFAULT_STREAM.map((i) => ({ ...i, src: [...i.src] as Instr["src"] }));
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`)!;

  const draw = () => {
    const t = tags(stream, cfg);
    stream.forEach((ins, i) => {
      ins.src.forEach((_, j) => {
        const el = part(`bank-${i}-${j}`);
        el.textContent = `b${t.banks[i][j]}`;
        el.className = `rbc-bank rbc-k${t.banks[i][j]}`;
      });
      const n = part(`n-${i}`);
      n.textContent = String(t.n[i]);
      n.dataset.stall = String(t.n[i] > 1);
    });
    part("grid").innerHTML = grid(stream, cfg);
    part("summary").innerHTML = summary(stream, cfg);
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el.name === "config") {
      cfg = CONFIGS.find((c) => configKey(c) === el.value) ?? cfg;
      return schedule();
    }
    const m = /^src-(\d)-(\d)$/.exec(el.name);
    if (!m || el.value === "") return;
    const v = Math.max(0, Math.min(MAX_REG, Math.round(Number(el.value))));
    if (!Number.isFinite(v)) return;
    stream[Number(m[1])].src[Number(m[2])] = v;
    schedule();
  };
  // a blank or out-of-range entry snaps back to the register in use
  const onChange = (event: Event) => {
    const el = event.target as HTMLInputElement;
    const m = /^src-(\d)-(\d)$/.exec(el.name);
    if (m) el.value = String(stream[Number(m[1])].src[Number(m[2])]);
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onChange);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onChange);
  };
}
