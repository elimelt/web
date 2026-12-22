// Browser side of the umalloc heap figure: runs malloc from the call form
// and free from a click on a block, then redraws the heap, totals and log.

import { enableControls, lookup } from "../../shared/dom";
import { doFree, doMalloc, heapSvg, initialState, logList, totals, type State } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.umalloc-heap");
  if (!figure) return () => {};
  const { part, input } = lookup(figure);
  const form = part("form") as HTMLFormElement;
  const heapEl = part("heap");
  const bytes = input("bytes");
  let state: State = initialState();

  const draw = (focusAddr?: number) => {
    heapEl.innerHTML = heapSvg(state);
    part("totals").innerHTML = totals(state);
    part("log").innerHTML = logList(state);
    if (focusAddr !== undefined) {
      const blocks = [...heapEl.querySelectorAll<SVGGElement>(".umh-used")];
      // Keep focus near where it was: the next allocated block at or after the freed address.
      (blocks.find((g) => Number(g.dataset.addr) >= focusAddr) ?? blocks[blocks.length - 1])?.focus();
    }
  };

  const malloc = (n: number) => {
    if (!Number.isFinite(n) || n < 0) return;
    doMalloc(state, Math.min(200000, Math.floor(n)));
    draw();
  };

  const onSubmit = (event: Event) => {
    event.preventDefault();
    malloc(Number(bytes.value));
  };

  const onClick = (event: MouseEvent) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (b && !b.disabled) {
      if (b.name === "quick") {
        bytes.value = b.value;
        malloc(Number(b.value));
      } else if (b.name === "reset") {
        state = initialState();
        draw();
      }
      return;
    }
    const g = (event.target as Element).closest<SVGGElement>(".umh-used");
    if (g) {
      const addr = Number(g.dataset.addr);
      doFree(state, addr);
      draw();
    }
  };

  const onKey = (event: KeyboardEvent) => {
    const g = (event.target as Element).closest<SVGGElement>(".umh-used");
    if (!g || (event.key !== "Enter" && event.key !== " " && event.key !== "Delete")) return;
    event.preventDefault();
    const addr = Number(g.dataset.addr);
    doFree(state, addr);
    draw(addr);
  };

  form.addEventListener("submit", onSubmit);
  figure.addEventListener("click", onClick);
  heapEl.addEventListener("keydown", onKey);
  enableControls(figure);
  figure.dataset.live = "true";
  return () => {
    form.removeEventListener("submit", onSubmit);
    figure.removeEventListener("click", onClick);
    heapEl.removeEventListener("keydown", onKey);
  };
}
