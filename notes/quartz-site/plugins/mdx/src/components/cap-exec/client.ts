// Browser side of the execve capability figure: toggling a cell in the
// before or file rows, a uid, the set-user-ID owner or a flag reruns the
// kernel's execve rules and redraws the after rows, the rule lines and the
// masks.

import { enableControls, instancePrefix, lookup } from "../../shared/dom";
import { bit, CASES, execve, findCase, OTHERS, OTHERS_MASK, setBits, type GridRow } from "./model";
import { grid, hex, idControls, initialState, match, outcome, rules, type State } from "./render";

/** A key that finds the same control after a redraw, so keyboard focus survives it. */
const controlKey = (b: HTMLButtonElement) => [b.name, b.value, b.dataset.row ?? "", b.dataset.col ?? ""].join("|");

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.cpx");
  if (!figure) return () => {};
  const { part } = lookup(figure);
  const select = figure.querySelector<HTMLSelectElement>('select[name="preset"]');
  if (!select) return () => {};
  // The rules list describes the grid; link them with ids unique on this page.
  const id = instancePrefix("cpx");
  part("rules").id = `${id}-rules`;
  part("grid").setAttribute("aria-describedby", `${id}-rules`);

  let s: State = initialState(figure.dataset.preset);

  const draw = (focusKey?: string) => {
    const r = execve(s.before, s.file);
    part("ids").innerHTML = idControls(s);
    part("grid").innerHTML = grid(s, r);
    part("outcome").innerHTML = outcome(r);
    part("rules").innerHTML = rules(r);
    const m = match(s, r);
    part("match").textContent = m.text;
    part("match").dataset.tone = m.tone;
    part("hex").innerHTML = hex(s, r);
    select.value = findCase(s.before, s.file)?.key ?? "custom";
    enableControls(figure);
    if (focusKey) {
      for (const b of figure.querySelectorAll<HTMLButtonElement>("button")) {
        if (controlKey(b) === focusKey) {
          b.focus();
          break;
        }
      }
    }
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const before = { ...s.before };
    const file = { ...s.file };
    switch (b.name) {
      case "cell": {
        const row = b.dataset.row as GridRow;
        const col = b.dataset.col!;
        const mask = col === "others" ? OTHERS_MASK : bit(Number(col));
        const cur = row === "fP" ? file.fP : row === "fI" ? file.fI : before[row];
        const on = col === "others" ? OTHERS.some((c) => (cur & bit(c)) === 0n) : (cur & mask) === 0n;
        s = setBits(before, file, row, mask, on);
        break;
      }
      case "fE":
        s = { before, file: { ...file, fE: !file.fE } };
        break;
      case "ruid":
      case "euid":
        before[b.name] = Number(b.value);
        s = { before, file };
        break;
      case "suid":
        s = { before, file: { ...file, suid: b.value === "none" ? null : Number(b.value) } };
        break;
      case "nnp":
      case "noroot":
        before[b.name] = !before[b.name];
        s = { before, file };
        break;
      default:
        return;
    }
    draw(controlKey(b));
  };
  const onSelect = () => {
    if (!CASES.some((c) => c.key === select.value)) return;
    s = initialState(select.value);
    draw();
  };

  figure.addEventListener("click", onClick);
  select.addEventListener("change", onSelect);
  draw();
  return () => {
    figure.removeEventListener("click", onClick);
    select.removeEventListener("change", onSelect);
  };
}
