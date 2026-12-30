import { define, enable, part } from "#lib/figure.ts";
import { type Fault, broken, carry, judge, play } from "./model.ts";
import { OPENING, drawing, tabsHtml, verdictHtml } from "./render.ts";

define("rpc-break", (root) => {
  let { server, faults } = OPENING;
  const fallen = new Set<number>();
  const tabs = part(root, "tabs");
  const picture = part(root, "drawing");

  const draw = (focus?: string) => {
    const run = play(server, faults);
    faults = run.attempts.map((a) => a.fault).filter((f) => f !== "ok");
    if (broken(judge(run))) fallen.add(server);
    tabs.innerHTML = tabsHtml(server, fallen);
    for (const el of root.querySelectorAll<HTMLElement>("[data-code]")) el.hidden = Number(el.dataset.code) !== server;
    picture.innerHTML = drawing(run);
    part(root, "verdict").innerHTML = verdictHtml(run);
    if (focus) root.querySelector<HTMLElement>(focus)?.focus();
  };
  const press = (el: Element) => {
    const [send, fault] = el.getAttribute("data-cut")!.split("|") as [string, Fault];
    const at = Number(send);
    faults = [...faults];
    // Pressed again, the fault goes away and so does everything after it.
    if (faults[at] === fault) faults.length = at;
    else faults[at] = fault;
    draw(`[data-cut="${send}|${fault}"]`);
  };

  tabs.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-server]");
    if (!el) return;
    const to = Number(el.dataset.server);
    faults = carry(faults, to);
    server = to;
    draw(`[data-server="${to}"]`);
  });
  picture.addEventListener("click", (event) => {
    const el = (event.target as Element).closest("[data-cut]");
    if (el) press(el);
  });
  picture.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const el = (event.target as Element).closest("[data-cut]");
    if (!el) return;
    event.preventDefault();
    press(el);
  });
  enable(root);
  return {
    /** "3 crash:note" or "1 request,reply": a server and its faults. */
    apply(state) {
      const [n, list = ""] = state.split(" ");
      server = Number(n) - 1;
      faults = list ? (list.split(",") as Fault[]) : [];
      draw();
    },
    target: () => root.querySelector(".bench"),
  };
});
