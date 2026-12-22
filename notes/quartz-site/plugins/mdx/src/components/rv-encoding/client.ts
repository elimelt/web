// Browser side of the rv-encoding figure: flipping a bit, typing a word or
// picking an example decodes the new word and redraws every part from the
// same functions the build used.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { decode, hex, parseWord } from "./model";
import { asm, fields, immBlock, startWord, word, EXAMPLES } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.rv-encoding");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const hexInput = input("word");
  const select = figure.querySelector<HTMLSelectElement>('select[name="example"]')!;
  let w = parseWord(hexInput.value) ?? startWord(figure.dataset.word);
  let hot: number | null = null;

  const highlight = () => {
    for (const el of part("imm").querySelectorAll("[data-j]")) el.classList.toggle("rv-encoding-hot", hot !== null && el.getAttribute("data-j") === String(hot));
    for (const el of part("word").querySelectorAll<HTMLElement>("[data-bit]")) el.classList.toggle("rv-encoding-hot", hot !== null && el.dataset.bit === String(hot));
  };

  const draw = () => {
    const focused = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>(".rv-encoding-bit");
    const focusBit = focused && part("word").contains(focused) ? focused.dataset.bit : null;
    const focusWide = focused?.closest(".rv-encoding-wide") !== null;
    const d = decode(w);
    part("word").innerHTML = word(d);
    part("word").querySelectorAll<HTMLButtonElement>("button").forEach((b) => (b.disabled = false));
    part("imm").innerHTML = immBlock(d);
    const a = asm(d);
    part("asm").textContent = a.text;
    part("asm").dataset.ok = String(a.ok);
    part("fmt").textContent = a.fmt;
    part("fields").innerHTML = fields(d);
    if (document.activeElement !== hexInput) hexInput.value = hex(w);
    const cur = hex(w);
    select.value = EXAMPLES.some(([h]) => h === cur) ? cur : "";
    if (focusBit !== null && focusBit !== undefined) {
      part("word")
        .querySelector<HTMLButtonElement>(`${focusWide ? ".rv-encoding-wide" : ".rv-encoding-narrow"} [data-bit="${focusBit}"]`)
        ?.focus();
    }
    highlight();
  };
  const { schedule, cancel } = frameScheduler(draw);

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button.rv-encoding-bit");
    if (!b || b.disabled) return;
    w = (w ^ (1 << Number(b.dataset.bit))) >>> 0;
    // redraw now, so the focused button is replaced in the same task
    draw();
  };

  const onKey = (event: KeyboardEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button.rv-encoding-bit");
    if (!b) return;
    const step = event.key === "ArrowLeft" ? 1 : event.key === "ArrowRight" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = Number(b.dataset.bit) + step;
    if (next < 0 || next > 31) return;
    const scope = b.closest(".rv-encoding-wide, .rv-encoding-narrow")!;
    scope.querySelector<HTMLButtonElement>(`[data-bit="${next}"]`)?.focus();
  };

  const onOver = (event: Event) => {
    const el = (event.target as Element).closest<HTMLElement>("[data-bit]");
    const next = el ? Number(el.dataset.bit) : null;
    if (next !== hot) {
      hot = next;
      highlight();
    }
  };
  const onOut = () => {
    hot = null;
    highlight();
  };

  const onInput = (event: Event) => {
    if (event.target === hexInput) {
      const v = parseWord(hexInput.value);
      hexInput.setAttribute("aria-invalid", String(v === null));
      if (v !== null) {
        w = v;
        schedule();
      }
    } else if (event.target === select && select.value) {
      w = parseWord(select.value)!;
      hexInput.value = hex(w);
      schedule();
    }
  };
  const onBlur = () => {
    hexInput.value = hex(w);
    hexInput.removeAttribute("aria-invalid");
  };

  const wordPart = part("word");
  wordPart.addEventListener("click", onClick);
  wordPart.addEventListener("keydown", onKey);
  wordPart.addEventListener("pointerover", onOver);
  wordPart.addEventListener("focusin", onOver);
  wordPart.addEventListener("pointerleave", onOut);
  wordPart.addEventListener("focusout", onOut);
  figure.addEventListener("input", onInput);
  hexInput.addEventListener("blur", onBlur);
  enableControls(figure);
  draw();

  return () => {
    wordPart.removeEventListener("click", onClick);
    wordPart.removeEventListener("keydown", onKey);
    wordPart.removeEventListener("pointerover", onOver);
    wordPart.removeEventListener("focusin", onOver);
    wordPart.removeEventListener("pointerleave", onOut);
    wordPart.removeEventListener("focusout", onOut);
    figure.removeEventListener("input", onInput);
    hexInput.removeEventListener("blur", onBlur);
    cancel();
  };
}
