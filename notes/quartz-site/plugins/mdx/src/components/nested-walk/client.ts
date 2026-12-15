// Browser side of the nested page-walk figure. Any change to the settings
// rebuilds the walk from the model and shows it complete; Step, Back and Reset
// move through its references one at a time, and Play steps on a timer.

import { enableControls, lookup } from "../../shared/dom";
import { PRESETS, isLevels, isMode, isPageSize, walk, type Mode, type Settings, type Walk } from "./model";
import { count, formula, grid, legend, status } from "./render";

const STEP_MS = 420;

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.nw");
  if (!figure) return () => {};
  const { part, input, button } = lookup(figure);
  const select = (name: string) => {
    const el = figure.querySelector<HTMLSelectElement>(`select[name="${name}"]`);
    if (!el) throw new Error(`figure has no select ${name}`);
    return el;
  };
  const gLevels = select("guest-levels");
  const gPage = select("guest-page");
  const hLevels = select("host-levels");
  const hPage = select("host-page");
  const cached = input("cached");
  const preset = PRESETS[figure.dataset.preset ?? "full"] ?? PRESETS.full;
  let mode: Mode = isMode(figure.dataset.mode) ? figure.dataset.mode : preset.mode;

  // Browsers may restore form values on reload, so read the controls themselves.
  const settings = (): Settings => {
    const gl = Number(gLevels.value);
    const hl = Number(hLevels.value);
    return {
      guestLevels: isLevels(gl) ? gl : preset.guestLevels,
      hostLevels: isLevels(hl) ? hl : preset.hostLevels,
      guestPage: isPageSize(gPage.value) ? gPage.value : preset.guestPage,
      hostPage: isPageSize(hPage.value) ? hPage.value : preset.hostPage,
      mode,
      cached: cached.checked,
    };
  };

  let w: Walk = walk(settings());
  let pos = w.refs.length;
  let timer = 0;

  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };

  const draw = () => {
    part("grid").innerHTML = grid(w, pos);
    part("count").textContent = count(w, pos);
    part("status").textContent = status(w, pos);
    button("back").disabled = pos === 0;
    button("reset").disabled = pos === 0;
    button("step").disabled = timer !== 0;
    button("play").textContent = timer ? "Pause" : "Play";
  };

  const drawSettings = () => {
    const shadow = mode === "shadow";
    figure.classList.toggle("nw-is-shadow", shadow);
    button("mode-nested").setAttribute("aria-pressed", String(!shadow));
    button("mode-shadow").setAttribute("aria-pressed", String(shadow));
    // In shadow mode the hardware never walks the host table, so its depth and the cache box do not apply.
    hLevels.disabled = shadow;
    cached.disabled = shadow;
    part("legend").innerHTML = legend(w);
    part("formula").textContent = formula(w);
  };

  const rebuild = () => {
    stop();
    w = walk(settings());
    pos = w.refs.length;
    drawSettings();
    draw();
  };

  const tick = () => {
    if (pos >= w.refs.length) {
      stop();
    } else {
      pos += 1;
      if (pos >= w.refs.length) stop();
    }
    draw();
  };

  const onClick = (ev: Event) => {
    const b = (ev.target as Element).closest<HTMLButtonElement>("button");
    if (!b || b.disabled || !figure.contains(b)) return;
    const total = w.refs.length;
    switch (b.name) {
      case "mode-nested":
      case "mode-shadow": {
        const next: Mode = b.name === "mode-shadow" ? "shadow" : "nested";
        if (next !== mode) {
          mode = next;
          rebuild();
        }
        return;
      }
      case "step":
        // From the finished walk, Step starts it again at the first reference.
        pos = pos >= total ? 1 : pos + 1;
        break;
      case "back":
        stop();
        pos = Math.max(0, pos - 1);
        break;
      case "reset":
        stop();
        pos = 0;
        break;
      case "play":
        if (timer) stop();
        else {
          if (pos >= total) pos = 0;
          timer = window.setInterval(tick, STEP_MS);
        }
        break;
      default:
        return;
    }
    draw();
  };

  const selects = [gLevels, gPage, hLevels, hPage];
  figure.addEventListener("click", onClick);
  for (const s of selects) s.addEventListener("change", rebuild);
  cached.addEventListener("change", rebuild);
  enableControls(figure);
  rebuild();
  return () => {
    stop();
    figure.removeEventListener("click", onClick);
    for (const s of selects) s.removeEventListener("change", rebuild);
    cached.removeEventListener("change", rebuild);
  };
}
