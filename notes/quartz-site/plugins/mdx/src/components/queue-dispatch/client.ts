// Browser side of the dispatch figure: a click (or Enter) on a server's lane
// places the arriving job there, and the lanes, the next job and the score
// table are redrawn from the replayed choices. "New jobs" draws a fresh
// arrival sequence; "Start over" clears the choices.

import { enableControls, lookup } from "../../shared/dom";
import { jobsOf, lanesHtml, nextHtml, statusHtml, tableHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.qd");
  if (!figure) return () => {};
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const { part, button } = lookup(figure);
  const lanes = part("lanes");
  const restart = button("restart");
  const fresh = button("fresh");
  let jobs = jobsOf(s);

  const draw = (focus?: number) => {
    lanes.innerHTML = lanesHtml(s, jobs, true);
    part("next").innerHTML = nextHtml(jobs, s.choices.length);
    part("status").innerHTML = statusHtml(s, jobs);
    part("table").innerHTML = tableHtml(s, jobs);
    if (focus !== undefined) {
      const lane = lanes.querySelector<HTMLButtonElement>(`button[data-server="${focus}"]`);
      if (lane && !lane.disabled) lane.focus();
      else restart.focus();
    }
  };

  const onLane = (e: Event) => {
    const lane = (e.target as Element).closest<HTMLButtonElement>("button.qd-lane");
    if (!lane || lane.disabled || s.choices.length >= jobs.length) return;
    const server = Number(lane.dataset.server);
    s.choices.push(server);
    draw(server);
  };
  const onRestart = () => {
    s.choices = [];
    draw();
  };
  const onFresh = () => {
    s.seed += 1;
    s.choices = [];
    jobs = jobsOf(s);
    draw();
  };

  lanes.addEventListener("click", onLane);
  restart.addEventListener("click", onRestart);
  fresh.addEventListener("click", onFresh);
  enableControls(figure);
  draw();
  return () => {
    lanes.removeEventListener("click", onLane);
    restart.removeEventListener("click", onRestart);
    fresh.removeEventListener("click", onFresh);
  };
}
