// Browser side of the virtual circuit figure. The reader builds a circuit by
// clicking (or pressing Enter on) a host, the switches in order, and the
// destination host; the model allocates VCIs and installs table rows. "Send
// a packet" forwards one packet by table lookups and animates it hop by hop
// with its label rewritten at each switch.

import { enableControls, prefersReducedMotion } from "../../shared/dom";
import { forward, node, setup, teardown, type Hop } from "./model";
import { candidates, circuitsHtml, counts, graph as graphHtml, initialState, LAYOUTS, START, tablesHtml } from "./render";

const HOP_MS = 650;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.vc-label-swap");
  if (!figure) return () => {};
  const part = (n: string) => figure.querySelector<HTMLElement>(`[data-part="${n}"]`)!;
  const graph = part("graph");
  const s = initialState();
  let anim: { hops: Hop[]; circuit: number; start: number; frame: number; index: number } | null = null;

  const focusKey = (): string | null => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || !figure.contains(a)) return null;
    if (a.dataset?.node) return `[data-node="${a.dataset.node}"]`;
    if (a instanceof HTMLButtonElement) return `button[name="${a.name}"][value="${a.value}"]`;
    return null;
  };

  const draw = () => {
    const key = focusKey();
    graph.innerHTML = graphHtml(s);
    part("status").textContent = s.status;
    part("tables").innerHTML = tablesHtml(s);
    part("counts").innerHTML = counts(s);
    part("circuits").innerHTML = circuitsHtml(s, true);
    if (key) [...figure.querySelectorAll<HTMLElement>(key)].find((el) => el.getClientRects().length)?.focus();
  };

  const packet = (hop: Hop, f: number) => {
    for (const layout of ["wide", "narrow"] as const) {
      const g = graph.querySelector(`.vc-label-swap-${layout} [data-part="packet"]`);
      const [px, py] = LAYOUTS[layout].at[hop.from];
      const [qx, qy] = LAYOUTS[layout].at[hop.to];
      const x = (px + (qx - px) * f).toFixed(1);
      const y = py + (qy - py) * f;
      if (g) g.innerHTML = `<circle class="vc-label-swap-pkt" cx="${x}" cy="${y.toFixed(1)}" r="7"/><text class="vc-label-swap-pktlabel" x="${x}" y="${(y - 12).toFixed(1)}" text-anchor="middle">VCI ${hop.vci}</text>`;
    }
  };

  const trace = (hops: Hop[]) => hops.map((h) => `${h.vci} on ${h.from}–${h.to}`).join(", ");

  const stop = () => {
    if (anim) cancelAnimationFrame(anim.frame);
    anim = null;
    s.active = null;
  };

  const step = (now: number) => {
    if (!anim) return;
    const elapsed = Math.max(0, now - anim.start);
    const i = Math.min(anim.hops.length - 1, Math.floor(elapsed / HOP_MS));
    const hop = anim.hops[i];
    if (i !== anim.index) {
      anim.index = i;
      // The packet has left hop.from: if that is a switch, its row just rewrote the label.
      s.active = { circuit: anim.circuit, switch: node(hop.from).kind === "switch" ? hop.from : null };
      draw();
    }
    packet(hop, Math.min(1, (elapsed - i * HOP_MS) / HOP_MS));
    if (elapsed < anim.hops.length * HOP_MS) anim.frame = requestAnimationFrame(step);
    else {
      anim = null;
      s.active = null;
      draw();
    }
  };

  const send = (id: number) => {
    stop();
    const c = s.net.circuits.find((x) => x.id === id);
    if (!c) return;
    const { hops, error } = forward(s.net, c.path[0], c.vcis[0]);
    s.status = error ?? `Packet from ${c.path[0]} reached ${hops[hops.length - 1].to}, carrying VCI ${trace(hops)}.`;
    if (prefersReducedMotion() || error) return draw();
    s.active = { circuit: id, switch: null };
    draw();
    anim = { hops, circuit: id, start: performance.now(), frame: 0, index: -1 };
    anim.frame = requestAnimationFrame(step);
  };

  const pick = (id: string) => {
    stop();
    const b = s.building;
    if (b.length && id === b[b.length - 1]) {
      b.pop();
      s.status = b.length ? `Path so far: ${b.join(" → ")}.` : START;
    } else if (!b.length) {
      if (node(id).kind === "host") {
        b.push(id);
        s.status = `From host ${id}: click the switch it connects to. Esc cancels.`;
      } else s.status = "Start at a host.";
    } else if (candidates(s).has(id)) {
      b.push(id);
      if (node(id).kind === "host") {
        const r = setup(s.net, b);
        if (r.ok) {
          s.net = r.net;
          s.status = `Circuit ${b[0]} → ${id} set up with VCIs ${r.circuit.vcis.join(", ")}: the lowest free on each link.`;
        } else s.status = r.why;
        s.building = [];
      } else {
        const next = [...candidates(s)];
        s.status = `Path so far: ${b.join(" → ")}. Next: ${next.join(", ") || "nowhere new; click the last node to step back"}.`;
      }
    } else {
      const next = [...candidates(s)];
      s.status = `From ${b[b.length - 1]} the circuit can go to ${next.join(", ") || "no unused neighbor"}.`;
    }
    draw();
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const n = target.closest<SVGGElement>("[data-node]");
    if (n) return pick(n.dataset.node!);
    const button = target.closest("button");
    if (!button) return;
    const id = Number(button.value);
    if (button.name === "send") send(id);
    else if (button.name === "down") {
      stop();
      s.net = teardown(s.net, id);
      s.status = "Circuit torn down; its VCIs are free on every link it used.";
      draw();
      // The button is gone; keep focus in the list.
      figure.querySelector<HTMLButtonElement>('button[name="send"]')?.focus();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const n = (event.target as Element).closest?.<SVGGElement>("[data-node]");
    if (n && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      pick(n.dataset.node!);
    } else if (event.key === "Escape" && s.building.length) {
      s.building = [];
      s.status = START;
      draw();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("keydown", onKey);
  enableControls(figure);
  draw();
  return () => {
    stop();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("keydown", onKey);
  };
}
