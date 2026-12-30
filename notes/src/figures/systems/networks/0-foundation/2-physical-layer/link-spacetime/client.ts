// Browser side: presses, drags and keys change the path; the model runs again
// and the drawing is redrawn.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { run, type Path } from "./model.ts";
import { VIEWS, drag, fromSlider, places, toSlider, withSwitches } from "./views.ts";
import { countHtml, headHtml, packetsText, plotHtml, scoreHtml, sentAt, wireHtml, wireText } from "./render.ts";

define("link-spacetime", (root) => {
  const v = VIEWS[root.dataset.view!];
  const plot = part(root, "plot");
  const head = part(root, "head");
  let path: Path = v.path;
  let time = sentAt(path);
  let held = -1;

  const draw = () => {
    const r = run(path);
    // Redrawing replaces what may have the focus, so it is given back.
    const a = root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const key = a?.dataset.link ? `[data-link="${a.dataset.link}"]` : a?.dataset.switch ? `[data-switch="${a.dataset.switch}"]` : a?.dataset.add ? `[data-add="${a.dataset.add}"]` : "";
    head.innerHTML = headHtml(v, path, r, true);
    head.querySelector(`.ls-grip[data-switch="${held}"]`)?.classList.add("ls-held");
    part(root, "draw").innerHTML = plotHtml(v, path, r);
    part(root, "score").innerHTML = scoreHtml(v, path, r);
    if (v.can.packets) {
      const slider = part<HTMLInputElement>(root, "packets");
      const text = packetsText(path, r);
      part(root, "count").textContent = text;
      slider.setAttribute("aria-valuetext", text);
      if (fromSlider(Number(slider.value)) !== path.packets) slider.value = String(toSlider(path.packets));
    }
    if (v.can.count) part(root, "switches").innerHTML = countHtml(path, true);
    if (v.can.wire) drawWire();
    if (key) {
      const again = root.querySelector<HTMLElement>(`${key}:not(:disabled)`) ?? root.querySelector<HTMLElement>("[data-add]:not(:disabled)");
      again?.focus({ preventScroll: true });
    }
  };
  const drawWire = () => {
    const old = part(root, "wire");
    const box = document.createElement("div");
    box.innerHTML = wireHtml(v, path, time, true);
    const next = box.firstElementChild!;
    // The same element stays, so a drag or the focus on it carries on.
    for (const name of next.getAttributeNames()) old.setAttribute(name, next.getAttribute(name)!);
    old.innerHTML = next.innerHTML;
    part(root, "where").textContent = wireText(v, path, time);
  };
  const soon = eachFrame(draw);
  const soonWire = eachFrame(drawWire);

  const setRate = (i: number, rate: number) => {
    path = { ...path, links: path.links.map((l, j) => (i < 0 || j === i ? { ...l, rate } : l)) };
    if (v.can.wire) time = sentAt(path);
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.dataset.link) {
      const i = Number(b.dataset.link);
      setRate(i, v.rates[(v.rates.indexOf(path.links[i].rate) + 1) % v.rates.length]);
    } else if (b.dataset.add) {
      path = withSwitches(path, path.cut.length + Number(b.dataset.add));
    } else if (b.dataset.switch) {
      path = { ...path, cut: path.cut.map((c, j) => (j === Number(b.dataset.switch) ? !c : c)) };
    } else return;
    draw();
  });

  if (v.can.packets) {
    part<HTMLInputElement>(root, "packets").addEventListener("input", (event) => {
      path = { ...path, packets: fromSlider(Number((event.target as HTMLInputElement).value)) };
      soon();
    });
  }

  if (v.can.wire) {
    const end = v.max * v.unit.s;
    const wire = part(root, "wire");
    const to = (event: PointerEvent) => {
      const box = plot.getBoundingClientRect();
      const t = ((event.clientY - box.top) / box.height) * end;
      // Catch on the two moments worth stopping at: the last bit leaves, the first lands.
      const stops = [sentAt(path), run(path).moving];
      const near = stops.find((s) => Math.abs(s - t) < 0.012 * end);
      time = Math.min(end, Math.max(0, near ?? t));
      soonWire();
    };
    let down = false;
    wire.addEventListener("pointerdown", (event) => {
      if (event.button) return;
      down = true;
      wire.setPointerCapture(event.pointerId);
      event.preventDefault();
      wire.focus({ preventScroll: true });
    });
    wire.addEventListener("pointermove", (event) => down && to(event));
    for (const type of ["pointerup", "pointercancel"] as const) wire.addEventListener(type, () => (down = false));
    wire.addEventListener("keydown", (event) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[event.key];
      if (!step && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      time = event.key === "Home" ? 0 : event.key === "End" ? end : Math.min(end, Math.max(0, time + step! * 0.1 * v.unit.s));
      drawWire();
    });
  }

  if (v.can.place) {
    const grip = (event: Event) => (event.target as Element).closest<HTMLElement>(".ls-grip");
    head.addEventListener("pointerdown", (event) => {
      const g = grip(event);
      if (!g || event.button) return;
      event.preventDefault();
      g.focus({ preventScroll: true });
      held = Number(g.dataset.switch);
      head.setPointerCapture(event.pointerId);
      draw();
    });
    head.addEventListener("pointermove", (event) => {
      if (held < 0) return;
      const box = plot.getBoundingClientRect();
      path = drag(path, held, (event.clientX - box.left) / box.width);
      soon();
    });
    for (const type of ["pointerup", "pointercancel"] as const) {
      head.addEventListener(type, () => {
        if (held < 0) return;
        held = -1;
        draw();
      });
    }
    head.addEventListener("keydown", (event) => {
      const g = grip(event);
      const step = { ArrowLeft: -0.01, ArrowDown: -0.01, ArrowRight: 0.01, ArrowUp: 0.01, PageDown: -0.1, PageUp: 0.1 }[event.key];
      if (!g || !step) return;
      event.preventDefault();
      const i = Number(g.dataset.switch);
      path = drag(path, i, places(path)[i] + step);
      draw();
    });
  }

  enable(root);
  if (v.can.packets) {
    // A reload may bring back where the slider stood.
    path = { ...path, packets: fromSlider(Number(part<HTMLInputElement>(root, "packets").value)) };
  }
  draw();

  return {
    // Names set whole states: "rate 1e10", "rate 1e9,1e9,1e10", "packets 62", "cut 1,0", "at 0.2,0.8", joined by ";".
    apply(state) {
      path = v.path;
      for (const one of state.split(";")) {
        const [what, value = ""] = one.trim().split(" ");
        const list = value.split(",").map(Number);
        if (what === "rate") path = { ...path, links: path.links.map((l, i) => ({ ...l, rate: list[i] ?? list[0] })) };
        if (what === "packets") path = { ...path, packets: list[0] };
        if (what === "cut") path = { ...path, cut: list.map(Boolean) };
        if (what === "at") list.forEach((x, i) => (path = drag(path, i, x)));
      }
      time = sentAt(path);
      draw();
    },
    target: () => plot,
  };
});
