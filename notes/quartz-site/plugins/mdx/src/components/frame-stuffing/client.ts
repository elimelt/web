// Browser side of the framing figure. encode: typing or picking a payload
// re-frames it; hovering over a cell marks the same payload byte in every
// row. resync: picking a scheme rebuilds the stream; clicking a byte flips
// its lowest bit and re-runs the receiver.

import { enableControls, lookup } from "../../shared/dom";
import { ACCM_DEFAULT, type StreamScheme, parsePayload, payloadById, formatPayload } from "./model";
import { decodeNote, defaultFlips, rowsHtml, rxHtml, verdict, wireHtml } from "./render";

function mountEncode(figure: HTMLElement): () => void {
  const { part, input } = lookup(figure);
  const text = input("payload");
  const accm = input("accm");
  const presets = [...figure.querySelectorAll<HTMLButtonElement>("button[data-payload]")];

  const draw = () => {
    const { bytes, truncated } = parsePayload(text.value);
    const map = accm.checked ? ACCM_DEFAULT : 0;
    part("rows").innerHTML = rowsHtml(bytes, map);
    part("note").textContent = decodeNote(bytes, map, truncated);
    for (const b of presets) b.setAttribute("aria-pressed", String(formatPayload(payloadById(b.dataset.payload).bytes) === text.value));
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button[data-payload]");
    if (!b) return;
    text.value = formatPayload(payloadById(b.dataset.payload).bytes);
    draw();
  };
  let hot: string | null = null;
  const mark = (src: string | null) => {
    if (src === hot) return;
    hot = src;
    for (const el of figure.querySelectorAll(".fs-hot")) el.classList.remove("fs-hot");
    if (src === null || src === "-1") return;
    for (const el of figure.querySelectorAll(`[data-src="${src}"]`)) el.classList.add("fs-hot");
  };
  const onOver = (event: Event) => mark((event.target as Element).closest<HTMLElement>("[data-src]")?.dataset.src ?? null);
  const onLeave = () => mark(null);

  text.addEventListener("input", draw);
  accm.addEventListener("change", draw);
  figure.addEventListener("click", onClick);
  figure.addEventListener("pointerover", onOver);
  figure.addEventListener("pointerleave", onLeave);
  enableControls(figure);
  draw();
  return () => {
    text.removeEventListener("input", draw);
    accm.removeEventListener("change", draw);
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("pointerover", onOver);
    figure.removeEventListener("pointerleave", onLeave);
  };
}

function mountResync(figure: HTMLElement): () => void {
  const { part, button } = lookup(figure);
  let scheme = (figure.dataset.scheme ?? "length") as StreamScheme;
  let flips = defaultFlips(scheme);

  const draw = (focus?: number) => {
    part("wire").innerHTML = wireHtml(scheme, flips);
    part("rx").innerHTML = rxHtml(scheme, flips);
    part("verdict").textContent = verdict(scheme, flips);
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button[data-scheme]")) b.setAttribute("aria-pressed", String(b.dataset.scheme === scheme));
    enableControls(figure);
    const d = defaultFlips(scheme);
    button("reset").disabled = flips.size === d.size && [...d].every((i) => flips.has(i));
    if (focus !== undefined) figure.querySelector<HTMLElement>(`button[data-i="${focus}"]`)?.focus();
  };

  const onClick = (event: Event) => {
    const t = event.target as Element;
    const byte = t.closest<HTMLButtonElement>("button[data-i]");
    if (byte) {
      const i = Number(byte.dataset.i);
      if (flips.has(i)) flips.delete(i);
      else flips.add(i);
      return draw(i);
    }
    const tab = t.closest<HTMLButtonElement>("button[data-scheme]");
    if (tab) {
      scheme = tab.dataset.scheme as StreamScheme;
      flips = defaultFlips(scheme);
      return draw();
    }
    if (t.closest('button[name="reset"]')) {
      flips = defaultFlips(scheme);
      draw();
    }
  };

  figure.addEventListener("click", onClick);
  draw();
  return () => figure.removeEventListener("click", onClick);
}

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.fs");
  if (!figure) return () => {};
  return figure.dataset.preset === "resync" ? mountResync(figure) : mountEncode(figure);
}
