// Browser side: each press sends the next packet of a queue.
import { define, part } from "#lib/figure.ts";
import { ABC } from "../link/cases.ts";
import { leanHtml, spoken, wireHtml } from "../link/render.ts";
import { FLUID, legal, send, settle, TOTAL, TURNS } from "./model.ts";
import { IN_TURN, queuesHtml, sayHtml, YOURS } from "./render.ts";

define("fluid-by-hand", (root) => {
  let picks = TURNS;
  let own = false;
  const back = part<HTMLButtonElement>(root, "back");
  const queues = part(root, "queues");

  const draw = (focus?: string) => {
    const r = send(picks);
    part(root, "lean").innerHTML = leanHtml(ABC, FLUID, r.out, TOTAL);
    part(root, "wire").innerHTML = wireHtml(ABC, FLUID, r.out, TOTAL);
    part(root, "wire").setAttribute("aria-label", spoken(ABC, r.out));
    part(root, "wire-name").textContent = own ? YOURS : IN_TURN;
    part(root, "say").innerHTML = sayHtml(r);
    queues.innerHTML = queuesHtml(picks, true);
    back.disabled = !own || !picks;
    if (focus) (queues.querySelector<HTMLButtonElement>(`[data-flow="${focus}"]:enabled`) ?? queues.querySelector<HTMLButtonElement>("button:enabled"))?.focus();
  };

  queues.addEventListener("click", (event) => {
    const flow = (event.target as Element).closest<HTMLElement>("[data-flow]")?.dataset.flow;
    if (!flow) return;
    // The first press on a finished wire starts a new one.
    const before = picks.length === ABC.length ? "" : picks;
    own = true;
    picks = settle(legal(before + flow));
    draw(flow);
  });
  back.addEventListener("click", () => {
    picks = picks.slice(0, -1);
    // What was sent without a choice goes back with the choice.
    while (picks && settle(picks) !== picks) picks = picks.slice(0, -1);
    draw();
  });
  draw();
  return {
    /** An order such as "CCCB", or "turns". */
    apply(state) {
      own = state !== "turns";
      picks = own ? settle(legal(state)) : TURNS;
      draw();
    },
  };
});
