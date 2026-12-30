// Browser side: a switch turns a router off or on in both networks at once.

import { define, enable, part } from "#lib/figure.ts";
import { step, type Event, type Router } from "./model.ts";
import { OPENING, broken, parts, view } from "./render.ts";

define("services-twice", (root) => {
  let v = view(OPENING);

  const draw = (aloud: boolean) => {
    const now = parts(v);
    for (const [name, html] of Object.entries(now)) part(root, name).innerHTML = html;
    for (const b of root.querySelectorAll<HTMLButtonElement>("[data-switch]")) {
      const on = v.now.on.has(b.dataset.switch as Router);
      b.setAttribute("aria-checked", String(on));
      b.querySelector("span")!.textContent = on ? "on" : "off";
    }
    part<HTMLButtonElement>(root, "call").setAttribute("aria-disabled", String(!broken(v.now)));
    if (aloud) part(root, "live").textContent = `Datagrams: ${now["datagram-say"]} Circuits: ${now["circuit-say"]}`;
  };
  const go = (event: Event) => {
    v = { before: v.now, now: step(v.now, event), event };
    draw(true);
  };

  enable(root);
  draw(false);
  root.addEventListener("click", (e) => {
    const at = e.target as Element;
    const r = (at.closest<HTMLElement>("[data-switch]")?.dataset.switch ?? at.closest<SVGElement>("[data-router]")?.dataset.router) as Router | undefined;
    if (r) go(v.now.on.has(r) ? `off ${r}` : `on ${r}`);
    else if (at.closest('[name="call"]') && broken(v.now)) go("call");
  });
  return {
    /** A script of events from the start, such as "off R2, on R2". */
    apply(script) {
      v = view(script);
      draw(true);
    },
    target: () => part(root, "datagram-net"),
  };
});
