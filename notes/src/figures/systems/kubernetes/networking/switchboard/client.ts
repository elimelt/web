// Browser side: every button changes the rules, the connections or both, and the board is drawn again.

import { define, enable, part } from "#lib/figure.ts";
import { MAX_PODS, add, address, averageRoll, list, opening, random, reconnect, remove, replace, start, type State } from "./model.ts";
import { clientsHtml, linesHtml, podsHtml, rolledHtml, saidHtml } from "./render.ts";

const STEP = 700; // ms between the pods of a rolling update

define("service-switchboard", (root) => {
  const rnd = random(Math.floor(Math.random() * 2 ** 32));
  let s: State = opening();
  let timer = 0;

  const draw = (what: string, said = saidHtml(what, s)) => {
    const at = document.activeElement as HTMLElement | null;
    const focus = at && root.contains(at) ? [at.dataset.do, at.dataset.id] : null;
    const row = at?.closest(".sb-pod") ? [...part(root, "pods").children].indexOf(at.closest(".sb-pod")!) : -1;
    part(root, "clients").innerHTML = clientsHtml(s);
    part(root, "lines").innerHTML = linesHtml(s);
    part(root, "pods").innerHTML = podsHtml(s, !timer);
    part(root, "said").innerHTML = said;
    for (const b of root.querySelectorAll<HTMLButtonElement>(".sb-acts button")) {
      b.setAttribute("aria-disabled", String(!!timer || (b.dataset.do === "add" && s.pods.length >= MAX_PODS)));
    }
    // The pods' buttons were replaced: put the focus back on the one in the same place.
    if (focus && row >= 0) {
      const place = focus[0] === "delete" ? 1 : 0;
      part(root, "pods").children[row]?.querySelectorAll<HTMLButtonElement>("button")[place]?.focus();
    }
  };

  const roll = () => {
    const old = s.pods.map((p) => p.id);
    const average = averageRoll(s, rnd);
    const step = () => {
      const id = old.shift();
      if (id === undefined) return;
      s = replace(s, id, rnd);
      timer = old.length ? window.setTimeout(step, STEP) : 0;
      const what = `${address(s.next - 1)} replaced ${address(id)}.`;
      draw(what, old.length ? saidHtml(what, s) : rolledHtml(s, average));
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      while (old.length > 1) s = replace(s, old.shift()!, rnd);
    }
    step();
  };

  const act = (what: string, id: number) => {
    if (what === "add") {
      s = add(s, rnd);
      draw(`${address(s.next - 1)} joined the rules.`);
    } else if (what === "out" || what === "in") {
      s = list(s, id, what === "in", rnd);
      draw(`${address(id)} ${what === "in" ? "is back in the rules" : "was taken out of the rules"}.`);
    } else if (what === "delete") {
      s = remove(s, id, rnd);
      draw(`${address(id)} was deleted, and ${address(s.next - 1)} started in its place.`);
    } else if (what === "reconnect") {
      s = reconnect(s, rnd);
      draw(s.moved.length ? "Every client connected again." : "No client could reconnect, because the rules hold no pod.");
    } else if (what === "roll") {
      roll();
    }
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[data-do]");
    if (b && b.getAttribute("aria-disabled") !== "true") act(b.dataset.do!, Number(b.dataset.id));
  });
  enable(root);
  part(root, "pods").innerHTML = podsHtml(s, true);

  return {
    apply(state) {
      clearTimeout(timer);
      timer = 0;
      if (state === "scale") {
        s = add(add(add(start(3, [1, 3, 2, 1, 1, 3, 2, 2, 3, 1, 2, 3]), rnd), rnd), rnd);
        draw("Scaled from 3 pods to 6.");
      } else if (state === "roll") {
        s = start(3, [1, 3, 2, 1, 1, 3, 2, 2, 3, 1, 2, 3]);
        roll();
      }
    },
  };
});
