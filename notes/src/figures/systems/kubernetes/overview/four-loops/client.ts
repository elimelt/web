// Browser side: edits go into the records, and the components that are
// switched on write one after another until none has anything left to do.

import { define, enable, part } from "#lib/figure.ts";
import { WHO, apply, deletePod, next, setSpec, settle, undone, type Image, type Records, type Who, type Write } from "./model.ts";
import { IMAGES, MOST, lackHtml, nowText, owed, podHtml, podItem, setHtml, spoken, start, statusHtml } from "./render.ts";

const BEAT = 300;

define("k8s-four-loops", (root) => {
  let s: Records = start();
  let on = new Set<Who>(WHO.filter((w) => w !== "scheduler"));
  let last: Who | undefined;
  let timer = 0;
  const one = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const set = (el: HTMLElement, html: string) => {
    if (el.innerHTML !== html) el.innerHTML = html;
  };

  const draw = (did?: Write) => {
    const owe = owed(s);
    for (const who of WHO) {
      one(`[data-who="${who}"] button`).setAttribute("aria-checked", `${on.has(who)}`);
      const now = one(`[data-now="${who}"]`);
      now.textContent = nowText(on.has(who), undone(s, who), did?.who === who ? did : undefined) || now.textContent;
    }
    part(root, "generation").textContent = `${s.generation}`;
    part(root, "replicas").textContent = `${s.replicas}`;
    for (const b of root.querySelectorAll<HTMLElement>("[data-image]")) b.setAttribute("aria-pressed", `${b.dataset.image === s.image}`);
    set(part(root, "status"), statusHtml(s, owe));
    for (const image of IMAGES) {
      set(one(`[data-set="${image}"]`), setHtml(s, image, owe));
      set(one(`[data-lack="${image}"]`), lackHtml(s, image));
      // Rows are kept by pod, so a button never changes under the pointer.
      const list = one(`[data-pods="${image}"]`);
      const pods = s.pods.filter((p) => p.image === image);
      for (const li of [...list.children] as HTMLElement[]) {
        if (pods.some((p) => `${p.id}` === li.dataset.id)) continue;
        if (li.contains(document.activeElement)) ((li.nextElementSibling ?? li.previousElementSibling)?.querySelector<HTMLElement>("button") ?? one("[data-image]")).focus();
        li.remove();
      }
      pods.forEach((p, i) => {
        let li = list.querySelector<HTMLElement>(`[data-id="${p.id}"]`);
        if (li) set(li.querySelector<HTMLElement>(".fl-pod")!, podHtml(p, owe));
        else {
          list.insertAdjacentHTML("beforeend", podItem(p, owe, true));
          li = list.lastElementChild as HTMLElement;
        }
        if (list.children[i] !== li) list.insertBefore(li, list.children[i]);
        li.querySelector("button")!.setAttribute("aria-disabled", `${p.stopping}`);
      });
    }
    for (const el of root.querySelectorAll(".fl-new")) el.classList.remove("fl-new");
    for (const at of did?.at.split(" ") ?? []) if (at) root.querySelector(`[data-at="${at}"]`)?.classList.add("fl-new");
  };

  const beat = () => {
    timer = 0;
    const w = next(s, on, last);
    if (!w) {
      draw();
      part(root, "say").textContent = spoken(s);
      return;
    }
    w.apply(s);
    last = w.who;
    draw(w);
    timer = window.setTimeout(beat, BEAT);
  };
  /** After an edit or a switch: show it, then let the loops run. */
  const go = () => {
    draw();
    timer ||= window.setTimeout(beat, BEAT);
  };

  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLElement>("button");
    if (!b || !root.contains(b)) return;
    const who = b.closest<HTMLElement>("[data-who]")?.dataset.who as Who | undefined;
    if (who) on.has(who) ? on.delete(who) : on.add(who);
    else if (b.dataset.image) setSpec(s, { image: b.dataset.image as Image });
    else if (b.dataset.step) setSpec(s, { replicas: Math.min(MOST, Math.max(1, s.replicas + Number(b.dataset.step))) });
    else if (b.dataset.delete) deletePod(s, Number(b.dataset.delete));
    go();
  });
  enable(root);
  draw();

  return {
    /** Words in order: fresh, running, settle, on, on:x, off, off:x,y, image:v2, replicas:5, delete. */
    apply(state) {
      for (const word of state.split(" ")) {
        const [verb, arg] = word.split(":");
        const some = (arg?.split(",") ?? WHO) as Who[];
        if (verb === "fresh") s = apply();
        if (verb === "running") settle((s = apply()), new Set(WHO));
        if (verb === "settle") settle(s, on);
        if (verb === "on") on = new Set([...on, ...some]);
        if (verb === "off") on = new Set([...on].filter((w) => !some.includes(w)));
        if (verb === "image") setSpec(s, { image: arg as Image });
        if (verb === "replicas") setSpec(s, { replicas: Number(arg) });
        if (verb === "delete") deletePod(s, s.pods.find((p) => !p.stopping)?.id ?? 0);
      }
      go();
    },
  };
});
