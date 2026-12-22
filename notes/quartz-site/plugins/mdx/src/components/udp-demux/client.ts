// Browser side of the UDP demultiplexing figure: every edit to the socket
// table or the datagram lane rebuilds the kernel's tables with the model and
// redelivers every datagram, in order.

import { enableControls, lookup } from "../../shared/dom";
import { WORLD, type Opt } from "./model";
import { GRAM_PORTS, MAX_GRAMS, MAX_ROWS, analyze, explain, gramRows, initialState, sockRows, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.udp-demux");
  if (!figure) return () => {};
  const { part, button } = lookup(figure);
  const socks = part("socks");
  const grams = part("grams");
  const why = part("why");
  const addSock = button("add-sock");
  const send = button("send");
  const sel = (name: string) => figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
  let state: State = initialState();

  const draw = (focus?: string) => {
    const active = document.activeElement as HTMLElement | null;
    const keep = focus ?? (active && figure.contains(active) ? keyOf(active) : null);
    const a = analyze(state);
    socks.innerHTML = sockRows(state, a);
    grams.innerHTML = gramRows(state, a);
    why.textContent = explain(state, a);
    for (const c of figure.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(".udp-demux-socks select, .udp-demux-socks button, .udp-demux-grams button"))
      c.disabled = false;
    addSock.disabled = state.rows.length >= MAX_ROWS;
    send.disabled = state.grams.length >= MAX_GRAMS;
    if (keep) (figure.querySelector<HTMLElement>(keep) ?? null)?.focus();
  };

  const keyOf = (el: HTMLElement): string | null => {
    const name = el.getAttribute("name");
    if (!name) return null;
    if (el.dataset.row !== undefined) return `[name="${name}"][data-row="${el.dataset.row}"]`;
    if (el.getAttribute("value") !== null && el.tagName === "BUTTON") return `button[name="${name}"][value="${el.getAttribute("value")}"]`;
    return `[name="${name}"]`;
  };

  const onChange = (event: Event) => {
    const el = event.target as HTMLSelectElement;
    const row = el.dataset.row;
    if (row === undefined) return;
    const r = { ...state.rows[Number(row)] };
    if (el.name === "addr") r.addr = el.value;
    else if (el.name === "port") r.port = Number(el.value);
    else if (el.name === "opt") r.opt = el.value as Opt;
    else if (el.name === "peer") r.peer = el.value === "none" ? null : Number(el.value);
    state = { ...state, rows: state.rows.map((x, i) => (i === Number(row) ? r : x)) };
    draw();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const v = Number(b.value);
    if (b.name === "pick") {
      state = { ...state, sel: v };
      draw();
    } else if (b.name === "drop-gram") {
      const grams = state.grams.filter((_, k) => k !== v);
      const sel = Math.max(0, Math.min(grams.length - 1, state.sel > v ? state.sel - 1 : state.sel));
      state = { ...state, grams, sel };
      draw(grams.length ? `button[name="pick"][value="${Math.min(v, grams.length - 1)}"]` : 'button[name="send"]');
    } else if (b.name === "drop-sock") {
      state = { ...state, rows: state.rows.filter((_, i) => i !== v) };
      draw(state.rows.length ? `select[name="addr"][data-row="${Math.min(v, state.rows.length - 1)}"]` : 'button[name="add-sock"]');
    } else if (b.name === "add-sock" && state.rows.length < MAX_ROWS) {
      state = { ...state, rows: [...state.rows, { addr: WORLD.hosts[0], port: WORLD.ports[0], opt: "none", peer: null }] };
      draw(`select[name="addr"][data-row="${state.rows.length - 1}"]`);
    } else if (b.name === "send" && state.grams.length < MAX_GRAMS) {
      const g = { src: Number(sel("g-src").value), dst: sel("g-dst").value, port: Number(sel("g-port").value) || GRAM_PORTS[0] };
      state = { ...state, grams: [...state.grams, g], sel: state.grams.length };
      draw('button[name="send"]');
    }
  };

  figure.addEventListener("change", onChange);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  figure.dataset.live = "true";
  draw();

  return () => {
    figure.removeEventListener("change", onChange);
    figure.removeEventListener("click", onClick);
  };
}
