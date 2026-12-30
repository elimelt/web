// Browser side: a slider for the clients, and choices of pool and boundary.
// Every change simulates a minute of the server again.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { simulate, type Pick, type Run } from "./model.ts";
import { START, lawHtml, limitHtml, pileSvg, roomHtml, rowsSvg, type State } from "./render.ts";

let count = 0;

define("ll-boundary", (root) => {
  const slider = part<HTMLInputElement>(root, "clients");
  const seen = new Map<string, Run>();
  let state: State = { ...START };

  const draw = eachFrame(() => {
    const id = `${state.clients} ${state.workers}`;
    const run = seen.get(id) ?? simulate(state.clients, state.workers);
    seen.set(id, run);
    part<HTMLOutputElement>(root, "count").value = String(state.clients);
    part(root, "rows").innerHTML = rowsSvg(run, state.pick);
    part(root, "room").innerHTML = roomHtml(state.clients);
    part(root, "pile").innerHTML = pileSvg(run, state.pick);
    part(root, "limit").innerHTML = limitHtml(state);
    part(root, "law").innerHTML = lawHtml(run, state.pick);
  });

  // Two of these on a page must not share a radio group.
  const own = `-${count++}`;
  for (const el of root.querySelectorAll<HTMLInputElement>('input[type="radio"]')) el.name += own;
  for (const el of root.querySelectorAll<HTMLInputElement>("input")) el.disabled = false;
  enable(root);

  root.addEventListener("input", (event) => {
    const el = event.target as HTMLInputElement;
    if (el === slider) state.clients = Number(el.value);
    else if (el.name.startsWith("llb-workers")) state.workers = Number(el.value);
    else state.pick = el.value as Pick;
    draw();
  });

  return {
    /** "12 2 stage": clients, I/O workers, boundary. */
    apply(text) {
      const [clients, workers, pick] = text.split(" ");
      state = { clients: Number(clients), workers: Number(workers), pick: pick as Pick };
      slider.value = clients;
      for (const el of root.querySelectorAll<HTMLInputElement>('input[type="radio"]')) el.checked = el.value === workers || el.value === pick;
      draw();
    },
  };
});
