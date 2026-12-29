// Browser side: the second address changes by its distance or bit by bit, and
// the page size decides which of its bits the program can see.

import { define, enable, part } from "#lib/figure.ts";
import { count } from "#lib/format.ts";
import { BITS, FIRST, flip, hex, inRange, type Page } from "./model.ts";
import { distanceWords, firstCells, l1Cells, l2Cells, pageCells, secondCells, type State } from "./render.ts";

define("address-ruler", (root) => {
  const distance = part<HTMLInputElement>(root, "distance");
  const state: State = { second: FIRST + Number(distance.defaultValue.replace(/,/g, "")), page: "4k" };
  const pages = root.querySelectorAll<HTMLInputElement>("[type=radio]");
  const bits = part(root, "second");
  let stop = 12;

  const draw = () => {
    part(root, "page").innerHTML = pageCells(state.page);
    part(root, "first").innerHTML = firstCells(state.second);
    bits.innerHTML = secondCells(state.second, true, stop);
    part(root, "l1").innerHTML = l1Cells(state);
    part(root, "l2").innerHTML = l2Cells(state);
    part(root, "hex").textContent = hex(state.second);
    part(root, "way").textContent = distanceWords(state.second);
    pages.forEach((r) => (r.checked = r.value === state.page));
  };
  const showDistance = () => (distance.value = count(Math.abs(state.second - FIRST)));
  const focusBit = () => bits.querySelector<HTMLElement>(`[data-bit="${stop}"]`)?.focus();

  enable(root);
  draw();
  distance.addEventListener("input", () => {
    const text = distance.value.replace(/[,\s]/g, "");
    const second = FIRST + Number(text);
    if (!/^-?\d+$/.test(text) || !inRange(second)) return;
    state.second = second;
    draw();
  });
  distance.addEventListener("change", showDistance);
  const toggle = (event: Event) => {
    const b = (event.target as Element).closest<HTMLElement>("[data-bit]");
    if (!b) return;
    stop = Number(b.dataset.bit);
    state.second = flip(state.second, stop);
    draw();
    showDistance();
    focusBit();
  };
  bits.addEventListener("click", toggle);
  bits.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle(event);
    }
    const step = { ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    stop = Math.max(0, Math.min(BITS - 1, stop + step));
    draw();
    focusBit();
  });
  root.addEventListener("change", (event) => {
    const r = event.target as HTMLInputElement;
    if (r.type !== "radio") return;
    state.page = r.value as Page;
    draw();
  });
  return {
    /** "4160" sets the distance, "4096 2m" the page size as well. */
    apply(what) {
      const [bytes, page] = what.split(" ");
      state.second = FIRST + Number(bytes);
      state.page = (page as Page) ?? "4k";
      draw();
      showDistance();
    },
  };
});
