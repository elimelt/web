// Browser side of the seccomp filter figure: pick a system call (a quick
// pick, a number, or a cell of the map), type the argument the profile's
// rules test, and switch layout or architecture; every change reruns the
// filter in the interpreter and redraws the verdict, the strip, the path and
// the map.

import { enableControls, frameScheduler, lookup } from "../../shared/dom";
import { parseArg, syscallName, syscallNumber } from "./model";
import { COMMON, argChipsHtml, argIndex, mapHead, measuredHtml, overviewHtml, runState, stripHtml, sysLabel, traceHtml, verdictHtml, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.scf");
  if (!figure) return () => {};
  const { part, input, output } = lookup(figure);
  const s: State = JSON.parse(figure.dataset.state ?? "{}");
  const nrIn = input("nr");
  const argIn = input("arg");
  const name = output("sysname");
  let mapKey = "";

  const draw = () => {
    const r = runState(s);
    const ai = s.arch === "x86_64" ? argIndex(r) : -1;
    part("verdict").innerHTML = verdictHtml(s);
    part("strip").innerHTML = stripHtml(s);
    part("trace").innerHTML = traceHtml(s);
    part("measured").innerHTML = measuredHtml(s);
    part("maphead").textContent = mapHead(s);
    const key = `${s.layout}/${s.arch}`;
    if (key !== mapKey) {
      part("overview").innerHTML = overviewHtml(s);
      mapKey = key;
    } else {
      figure.querySelector(".scf-map .scf-sel")?.classList.remove("scf-sel");
      figure.querySelector(`.scf-map [data-nr="${s.nr}"]`)?.classList.add("scf-sel");
    }
    part("argrow").hidden = ai < 0;
    part("argchips").hidden = ai < 0;
    if (ai >= 0) {
      part("argname").textContent = `args[${ai}]`;
      part("argchips").innerHTML = argChipsHtml(s, false);
    }
    name.value = sysLabel(s);
    for (const b of figure.querySelectorAll<HTMLButtonElement>(".scf-controls > .scf-chips button")) {
      b.setAttribute("aria-pressed", String(b.name === `sys-${syscallName(s.nr)}`));
    }
    for (const b of figure.querySelectorAll<HTMLButtonElement>("button.scf-seg")) {
      const on = b.name.startsWith("layout-") ? b.dataset.value === s.layout : b.dataset.value === s.arch;
      b.setAttribute("aria-pressed", String(on));
    }
  };
  const { schedule, cancel } = frameScheduler(draw);

  /** A new syscall: the argument starts at the quick pick's value, or 0. */
  const pick = (nr: number) => {
    if (!Number.isInteger(nr) || nr < 0 || nr > 1023) return;
    s.nr = nr;
    const preset = COMMON.find((c) => c.name === syscallName(nr))?.arg ?? "0";
    const v = parseArg(preset) ?? 0n;
    s.args[0] = v.toString();
    argIn.value = `0x${v.toString(16)}`;
    argIn.removeAttribute("aria-invalid");
    if (document.activeElement !== nrIn) nrIn.value = String(nr);
    schedule();
  };
  const setArg = (text: string) => {
    const v = parseArg(text);
    if (v === null) {
      argIn.setAttribute("aria-invalid", "true");
      return;
    }
    argIn.removeAttribute("aria-invalid");
    const ai = Math.max(0, argIndex(runState(s)));
    s.args[ai] = v.toString();
    schedule();
  };

  const onClick = (e: Event) => {
    const t = e.target as Element;
    const cell = t.closest<HTMLElement>(".scf-map [data-nr]");
    if (cell && figure.contains(cell)) {
      pick(Number(cell.dataset.nr));
      return;
    }
    const b = t.closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    if (b.name.startsWith("sys-")) {
      pick(syscallNumber(b.name.slice(4)));
    } else if (b.name.startsWith("layout-")) {
      s.layout = b.dataset.value === "tree" ? "tree" : "linear";
      schedule();
    } else if (b.name.startsWith("arch-")) {
      s.arch = b.dataset.value === "i386" ? "i386" : "x86_64";
      schedule();
    } else if (b.name.startsWith("argp")) {
      argIn.value = b.dataset.value ?? "0";
      setArg(argIn.value);
    }
  };
  const onNr = () => {
    const v = Number(nrIn.value);
    if (nrIn.value !== "" && Number.isInteger(v) && v >= 0 && v <= 1023) {
      nrIn.removeAttribute("aria-invalid");
      pick(v);
    } else nrIn.setAttribute("aria-invalid", "true");
  };
  const onArg = () => setArg(argIn.value);
  // Names are looked up lazily on hover so the build markup stays small.
  const onOver = (e: Event) => {
    const cell = (e.target as Element).closest<HTMLElement>(".scf-map [data-nr]");
    if (cell && !cell.title) {
      const nr = Number(cell.dataset.nr);
      cell.title = `${nr} ${s.arch === "x86_64" ? syscallName(nr) || "unassigned" : ""}`.trim();
    }
  };

  figure.addEventListener("click", onClick);
  figure.addEventListener("mouseover", onOver);
  nrIn.addEventListener("input", onNr);
  argIn.addEventListener("input", onArg);
  enableControls(figure);
  draw();
  return () => {
    cancel();
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("mouseover", onOver);
    nrIn.removeEventListener("input", onNr);
    argIn.removeEventListener("input", onArg);
  };
}
