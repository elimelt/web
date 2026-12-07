// Browser side of the ARIES stepper: the reader picks the crash point and the
// dirty pages written at the crash, then steps through restart recovery. Back
// pops a stack of earlier states; Crash now crashes during recovery and
// restarts it from what was durable.

import { lookup } from "../../shared/dom";
import { crashAt, crashDuringRecovery, next, startRecovery, timeline, type CrashImage, type PageId, type Rcv } from "./model";
import { logList, pages, parseProps, phases, tables, verdict, writeBoxes } from "./render";

export function mount(root: HTMLElement): () => void {
  const figure = root.querySelector<HTMLElement>("figure.ar");
  if (!figure) return () => {};
  const { part, input, output, button } = lookup(figure);
  const tl = timeline();
  const max = tl.full.length;
  const initial = parseProps({ crash: figure.dataset.crash, write: figure.dataset.write }, max);
  const slider = input("crash");
  let write: PageId[] = initial.write;

  let img: CrashImage;
  let dirty: PageId[];
  let crashes: number[];
  let round: number;
  let stack: Rcv[];
  const cur = () => stack[stack.length - 1];

  const begin = () => {
    const c = Number(slider.value);
    const pre = crashAt(c, []);
    dirty = pre.dirty;
    ({ img } = crashAt(c, write.filter((p) => dirty.includes(p))));
    crashes = [img.log.length];
    round = 1;
    stack = [startRecovery(img)];
    output("crash").value = String(c);
    part("writes").innerHTML = writeBoxes(dirty, write);
    for (const box of figure.querySelectorAll<HTMLInputElement>('input[name="write"]')) box.disabled = box.dataset.dirty !== "1";
  };

  const draw = () => {
    const s = cur();
    const focused = document.activeElement instanceof HTMLButtonElement && figure.contains(document.activeElement) ? document.activeElement.name : null;
    part("phases").innerHTML = phases(s);
    part("note").textContent = s.note;
    part("log").innerHTML = logList(s, tl, crashes, write.filter((p) => dirty.includes(p)));
    part("tables").innerHTML = tables(s);
    part("pages").innerHTML = pages(s);
    part("verdict").textContent = verdict(s, img, round);
    button("next").disabled = s.phase === "done";
    button("phase").disabled = s.phase === "done";
    button("back").disabled = stack.length < 2;
    button("recrash").disabled = s.phase === "done" || s.steps === 0;
    if (focused) {
      const b = button(focused);
      (b.disabled ? button("reset") : b).focus();
    }
    const curRow = part("log").querySelector<HTMLElement>(".cur, .fresh");
    const list = part("log");
    if (curRow && list.scrollHeight > list.clientHeight) {
      const top = curRow.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - curRow.offsetHeight) list.scrollTop = Math.max(0, top - list.clientHeight / 2);
    }
  };

  const push = (s: Rcv) => {
    stack.push(s);
    if (stack.length > 400) stack = stack.slice(-400);
    draw();
  };

  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>(".ar-bar button");
    if (!b) return;
    const s = cur();
    if (b.name === "next") push(next(s));
    else if (b.name === "phase") {
      let t = next(s);
      while (t.phase === s.phase && t.phase !== "done") t = next(t);
      push(t);
    } else if (b.name === "back" && stack.length > 1) {
      stack.pop();
      draw();
    } else if (b.name === "reset") {
      begin();
      draw();
    } else if (b.name === "recrash") {
      img = crashDuringRecovery(s, []);
      crashes = [...crashes, img.log.length];
      round += 1;
      stack = [startRecovery(img)];
      draw();
    }
  };

  const onInput = (event: Event) => {
    const t = event.target as HTMLInputElement;
    if (t === slider) {
      begin();
      draw();
    } else if (t.name === "write") {
      write = [...figure.querySelectorAll<HTMLInputElement>('input[name="write"]:checked')].map((x) => x.value);
      begin();
      draw();
    }
  };
  const onSubmit = (event: Event) => event.preventDefault();

  figure.addEventListener("click", onClick);
  figure.addEventListener("input", onInput);
  figure.addEventListener("change", onInput);
  figure.addEventListener("submit", onSubmit);
  slider.disabled = false;
  for (const b of figure.querySelectorAll<HTMLButtonElement>(".ar-bar button")) b.disabled = false;
  begin();
  draw();

  return () => {
    figure.removeEventListener("click", onClick);
    figure.removeEventListener("input", onInput);
    figure.removeEventListener("change", onInput);
    figure.removeEventListener("submit", onSubmit);
  };
}
