// Browser side of the ring buffer figure: Step applies the preset scenario's
// next operation; the other controls apply an operation of the reader's own
// choice, after which Step is off until Reset. Clicking a busy record picks
// it for commit or discard. Every redraw replays the operations from an
// empty ring.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { SCENARIOS, type Flag, type Op } from "./model";
import { logHtml, ringSvg, run, stepLabel, targetOptions, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rbs");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const { part, button } = lookup(figure);
  const select = (name: string) => figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  const scens = [...figure.querySelectorAll<HTMLButtonElement>("button.rbs-scen")];

  const draw = () => {
    const { ring, results } = run(s);
    const target = select("target");
    target.innerHTML = targetOptions(ring, s.target);
    s.target = target.value || null;
    part("ring").innerHTML = ringSvg(ring, s.target);
    part("log").innerHTML = logHtml(s, results);
    const step = button("step");
    step.textContent = stepLabel(s);
    step.disabled = s.manual || s.step >= SCENARIOS[s.scenario].steps.length;
    button("reset").disabled = s.ops.length === 0;
    const busy = !!s.target;
    button("commit").disabled = !busy;
    button("discard").disabled = !busy;
    target.disabled = !busy;
    scens.forEach((b) => b.setAttribute("aria-pressed", String(b.value === s.scenario)));
  };
  const sched = frameScheduler(draw);

  const manual = (op: Op) => {
    s.ops.push(op);
    s.manual = true;
    sched.schedule();
  };

  const onClick = (event: Event) => {
    const el = event.target as Element;
    const rec = el.closest<SVGGElement>("g.rbs-busy");
    if (rec) {
      s.target = rec.dataset.rec ?? null;
      sched.schedule();
      return;
    }
    const b = el.closest<HTMLButtonElement>("button");
    if (!b || !figure.contains(b)) return;
    if (b.name === "scenario") {
      s.scenario = b.value;
      s.step = 0;
      s.ops = [];
      s.manual = false;
      s.target = null;
    } else if (b.name === "step") {
      const st = SCENARIOS[s.scenario].steps[s.step];
      if (!st || s.manual) return;
      s.ops.push(st.op);
      s.step += 1;
    } else if (b.name === "reset") {
      s.step = 0;
      s.ops = [];
      s.manual = false;
      s.target = null;
    } else if (b.name === "reserve") return manual({ kind: "reserve", size: Number(select("size").value) });
    else if (b.name === "commit" || b.name === "discard") {
      if (!s.target) return;
      return manual({ kind: "commit", target: s.target, discard: b.name === "discard", flag: select("flag").value as Flag });
    } else if (b.name === "consume") return manual({ kind: "consume" });
    else if (b.name === "jump") return manual({ kind: "jump" });
    else return;
    sched.schedule();
  };

  const onChange = (event: Event) => {
    const el = event.target as HTMLSelectElement;
    if (el.name === "target") s.target = el.value || null;
    else if (el.name === "size") s.size = Number(el.value);
    else if (el.name === "flag") s.flag = el.value as Flag;
    else return;
    sched.schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const rec = (event.target as Element).closest<SVGGElement>("g.rbs-busy");
    if (!rec) return;
    event.preventDefault();
    s.target = rec.dataset.rec ?? null;
    sched.schedule();
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("change", onChange);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("keydown", onKey);
    sched.cancel();
  };
}
