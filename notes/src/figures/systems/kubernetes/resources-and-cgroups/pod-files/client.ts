// Browser side: reads the text after every edit, and follows the cursor.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { effect, leafId, type Leaf, NODE, PODS, type Pod, read, Refused, START, write } from "./model.ts";
import { deleteText, filesHtml, markedHtml, wordsHtml } from "./render.ts";
import { cut, YamlError } from "./yaml.ts";

define("pod-files", (root) => {
  const area = part<HTMLTextAreaElement>(root, "yaml");
  const marked = part(root, "marked");
  const words = part(root, "words");
  const del = part<HTMLButtonElement>(root, "delete");
  const type = part<HTMLButtonElement>(root, "type");
  const again = part<HTMLButtonElement>(root, "again");
  let home: string = START.pod;
  let chosen: string | null = START.select;
  let pod: Pod | null = null;
  let leaves: Leaf[] = [];
  // What the last deletion took out, and from which pod, until something else is done.
  let gone: { pod: Pod; leaf: Leaf } | null = null;

  const at = (): Leaf | null => leaves.find((l) => leafId(l) === chosen) ?? null;

  const draw = eachFrame(() => {
    const text = area.value;
    part(root, "edit").style.setProperty("--lines", String(text.split("\n").length));
    again.hidden = text === home;
    try {
      ({ pod, leaves } = read(text));
      const now = write(pod);
      const leaf = at();
      const e = leaf && effect(pod, leaf);
      const fits = now.reserved.cpu <= NODE.cpu && now.reserved.memory <= NODE.memory;
      if (gone) {
        const before = effect(gone.pod, gone.leaf);
        part(root, "files").innerHTML = filesHtml(write(gone.pod), now);
        words.innerHTML = wordsHtml(gone.pod, now, gone.leaf, before, true);
      } else {
        part(root, "files").innerHTML = filesHtml(now, e?.after ?? null);
        words.innerHTML = wordsHtml(pod, now, leaf, e);
      }
      root.classList.toggle("pf-stale", !fits);
    } catch (e) {
      if (!(e instanceof YamlError || e instanceof Refused)) throw e;
      if (e instanceof YamlError) leaves = [];
      words.textContent = e instanceof Refused ? `The API server rejects this pod: ${e.message}.` : `Not a valid pod spec: ${e.message}.`;
      root.classList.add("pf-stale");
    }
    const leaf = at();
    marked.innerHTML = markedHtml(text, leaves, leaf);
    marked.scrollLeft = area.scrollLeft;
    del.disabled = !leaf;
    del.textContent = deleteText(leaf);
  });

  // The quantity under the cursor, or the nearest one on its line.
  const follow = () => {
    if (root.ownerDocument.activeElement !== area) return;
    const pos = area.selectionStart;
    const text = area.value;
    const from = text.lastIndexOf("\n", pos - 1) + 1;
    const nl = text.indexOf("\n", pos);
    const to = nl < 0 ? text.length : nl;
    const gap = (l: Leaf): number => Math.max(l.start - pos, pos - l.end, 0);
    const near = leaves.filter((l) => l.start >= from && l.end <= to).sort((a, b) => gap(a) - gap(b))[0];
    if (!near || leafId(near) === chosen) return;
    chosen = leafId(near);
    gone = null;
    draw();
  };
  const set = (text: string, select: string | null) => {
    area.value = text;
    chosen = select;
    gone = null;
    draw();
  };
  const remove = (from: Pod, leaf: Leaf) => {
    set(cut(area.value, leaf.start, leaf.end), null);
    try {
      write(from);
      gone = { pod: from, leaf };
    } catch (e) {
      // It was refused before, so there is nothing to compare with.
      if (!(e instanceof Refused)) throw e;
    }
  };

  area.addEventListener("input", () => {
    gone = null;
    draw();
  });
  area.addEventListener("scroll", () => {
    marked.scrollLeft = area.scrollLeft;
  });
  document.addEventListener("selectionchange", follow);
  for (const event of ["selectionchange", "click", "keyup"]) area.addEventListener(event, follow);
  del.addEventListener("click", () => {
    const leaf = at();
    if (leaf && pod) remove(pod, leaf);
  });
  again.addEventListener("click", () => {
    set(home, START.select);
    area.focus({ preventScroll: true });
  });

  // On a touch screen a tap picks a quantity, and the keyboard stays away until it is asked for.
  const typing = (on: boolean) => {
    area.inputMode = on ? "text" : "none";
    type.setAttribute("aria-pressed", String(on));
  };
  if (matchMedia("(pointer: coarse)").matches) typing(false);
  type.addEventListener("click", () => {
    typing(type.getAttribute("aria-pressed") !== "true");
    area.blur();
    area.focus();
  });

  enable(root);
  draw();
  return {
    // "opening", or "opening web.limits.cpu" to pick a quantity as well, or "opening -web.limits.cpu" to delete it.
    apply: (state) => {
      const [name, id] = state.split(" ");
      home = PODS[name as keyof typeof PODS];
      if (id?.startsWith("-")) {
        const { pod: whole, leaves: all } = read(home);
        area.value = home;
        remove(whole, all.find((l) => leafId(l) === id.slice(1))!);
      } else set(home, id ?? null);
    },
  };
});
