// Browser side of the online-softmax figure: fetches the recorded rows (about
// 90 KB) when the figure first scrolls into view, then recomputes the stream
// or the split-KV merge on every control.

import { enableControls, frameScheduler, lookup, whenVisible } from "../../shared/dom";
import { decodeRow, type Row, type RowData } from "./model";
import { draw, type Mode, type ViewState } from "./view";

let cached: Promise<Record<string, RowData>> | null = null;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.am");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const ds = figure.dataset;
  const st: ViewState = {
    mode: (ds.mode ?? "stream") as Mode,
    rowKey: ds.row ?? "late-max",
    block: Number(ds.block ?? 32),
    step: Number(ds.step ?? 0),
    splits: Number(ds.splits ?? 4),
  };
  const slider = figure.querySelector<HTMLInputElement>('input[name="step"]');
  const stepOut = figure.querySelector<HTMLOutputElement>('output[name="step-out"]');
  let rows: Record<string, Row> = {};

  const redraw = () => {
    const row = rows[st.rowKey];
    if (!row) return;
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[name]")) {
      const v = b.dataset.v ?? "";
      const on = b.name === "row" ? v === st.rowKey : b.name === "block" ? Number(v) === st.block : Number(v) === st.splits;
      b.setAttribute("aria-pressed", String(on));
    }
    if (slider && stepOut) {
      const last = Math.ceil(row.keys / st.block) - 1;
      slider.max = String(last);
      st.step = Math.min(st.step, last);
      slider.value = String(st.step);
      stepOut.value = String(st.step + 1);
    }
    const out = draw(row, st);
    part("chart").innerHTML = out.chart;
    part("strip").innerHTML = out.strip;
    part("readout").innerHTML = out.readout;
  };
  const { schedule, cancel } = frameScheduler(redraw);

  const onClick = (ev: Event) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button[name]");
    if (!b || !figure.contains(b) || b.disabled) return;
    const v = b.dataset.v ?? "";
    if (b.name === "row") st.rowKey = v;
    if (b.name === "splits") st.splits = Number(v);
    if (b.name === "block") {
      // keep roughly the same number of keys read
      const keysRead = (st.step + 1) * st.block;
      st.block = Number(v);
      st.step = Math.max(0, Math.ceil(keysRead / st.block) - 1);
    }
    schedule();
  };
  const onInput = () => {
    if (slider) st.step = Number(slider.value);
    schedule();
  };
  figure.addEventListener("click", onClick);
  slider?.addEventListener("input", onInput);

  let alive = true;
  let started = false;
  const start = () => {
    started = true;
    cached ??= fetch(ds.src ?? "").then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    cached
      .then((d) => {
        if (!alive) return;
        rows = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, decodeRow(v)]));
        enableControls(figure);
        redraw();
      })
      .catch((e: unknown) => {
        cached = null;
        if (alive) part("readout").insertAdjacentHTML("beforeend", `<p>The recorded rows did not load (${(e as Error).message}).</p>`);
      });
  };
  const stop = whenVisible(figure, (v) => {
    if (v && !started) start();
  });
  return () => {
    alive = false;
    stop();
    cancel();
    figure.removeEventListener("click", onClick);
    slider?.removeEventListener("input", onInput);
  };
}
