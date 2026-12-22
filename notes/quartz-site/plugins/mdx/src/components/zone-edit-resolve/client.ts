// Browser side of the zone editor: every edit to a record or the query
// reruns the resolver over the edited zones and redraws the path, the result
// and the step numbers beside each record, without touching the field being
// typed in.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import type { RType } from "./model";
import { MAX_RECORDS, askedIn, badge, initialState, marks, pathHtml, resultHtml, run, zoneRows, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.zone-edit-resolve");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const result = part("result");
  const path = part("path");
  const state: State = initialState();

  const update = () => {
    const res = run(state);
    result.innerHTML = resultHtml(res);
    path.innerHTML = pathHtml(state, res);
    const mk = marks(res);
    for (const span of figure.querySelectorAll<HTMLElement>("[data-mark]")) span.innerHTML = badge(mk.get(span.dataset.mark!));
    for (const span of figure.querySelectorAll<HTMLElement>("[data-asked]")) span.textContent = askedIn(res, Number(span.dataset.asked));
    for (const b of figure.querySelectorAll<HTMLButtonElement>('button[name="add"]'))
      b.disabled = state.zones[Number(b.dataset.z)].records.length >= MAX_RECORDS;
  };
  const { schedule, cancel } = frameScheduler(update);

  const redrawZone = (z: number, focus: string | null) => {
    const res = run(state);
    figure.querySelector<HTMLElement>(`[data-recs="${z}"]`)!.innerHTML = zoneRows(state, z, res, true);
    update();
    if (focus) figure.querySelector<HTMLElement>(focus)?.focus();
  };

  const onInput = (event: Event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    if (el.name === "qname") state.qname = el.value;
    else if (el.name === "qtype") state.qtype = el.value as RType;
    else {
      const z = Number(el.dataset.z);
      const i = Number(el.dataset.i);
      const rec = state.zones[z]?.records[i];
      if (!rec) return;
      if (el.name === "rname") rec.name = el.value;
      else if (el.name === "rtype") rec.type = el.value as RType;
      else if (el.name === "rdata") rec.data = el.value;
      else return;
    }
    schedule();
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled) return;
    const z = Number(b.dataset.z);
    const recs = state.zones[z]?.records;
    if (!recs) return;
    if (b.name === "del") {
      const i = Number(b.dataset.i);
      recs.splice(i, 1);
      const next = Math.min(i, recs.length - 1);
      redrawZone(z, next >= 0 ? `button[name="del"][data-z="${z}"][data-i="${next}"]` : `button[name="add"][data-z="${z}"]`);
    } else if (b.name === "add" && recs.length < MAX_RECORDS) {
      const origin = state.zones[z].origin;
      recs.push({ name: origin === "." ? "" : origin, type: "A", data: "" });
      redrawZone(z, `input[name="rname"][data-z="${z}"][data-i="${recs.length - 1}"]`);
    }
  };

  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("click", onClick);
  enableControls(figure);
  figure.dataset.live = "true";
  update();

  return () => {
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("click", onClick);
    cancel();
  };
}
