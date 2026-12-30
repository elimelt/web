// Browser side: an edit of a row becomes a command, and the command is run.

import { define, enable, part } from "#lib/figure.ts";
import { command, edit, type Op, run } from "./model.ts";
import { after, logHtml, OPENING, type View, volumeHtml } from "./render.ts";

define("name-table", (root) => {
  let view: View = after(OPENING);
  const again = part<HTMLButtonElement>(root, "again");
  const box = (key: string): HTMLInputElement | null => root.querySelector(`[data-key="${key}"]`);

  const say = (note: string) => {
    part(root, "note").textContent = note;
  };
  const draw = () => {
    // Redrawing replaces the boxes, so give the focus back to the same place.
    const key = (document.activeElement as HTMLElement | null)?.dataset?.key;
    for (const vol of [0, 1]) part(root, `v${vol}`).innerHTML = volumeHtml(view.state, vol);
    part(root, "log").innerHTML = logHtml(view.log);
    say(view.note);
    again.hidden = false;
    enable(root);
    if (key) box(key)?.focus();
  };
  const act = (op: Op) => {
    const r = run(view.state, op);
    view = { state: r.state, note: r.note, log: [...view.log.slice(-2), { command: command(op), error: r.error }] };
    draw();
  };
  const read = (vol: number, i: number) => {
    const name = box(`${vol} ${i} name`)!.value.trim();
    const no = box(`${vol} ${i} no`)!.value;
    const op = edit(view.state, vol, i, name, no);
    if (!op) return;
    if ("why" in op) say(op.why);
    else act(op);
  };

  root.addEventListener("change", (event) => {
    const key = (event.target as HTMLElement).dataset.key;
    if (!key) return;
    const [vol, i] = key.split(" ").map(Number);
    // Half of a new row: wait for the other half.
    const half = !view.state.rows[vol][i] && ["name", "no"].some((k) => !box(`${vol} ${i} ${k}`)!.value.trim());
    // Let the focus move on first, when Tab or a click elsewhere caused this.
    if (!half) setTimeout(() => read(vol, i), 0);
  });
  root.addEventListener("keydown", (event) => {
    const el = event.target as HTMLInputElement;
    if (event.key !== "Enter" || !el.dataset.key || event.isComposing) return;
    event.preventDefault();
    const [vol, i, what] = el.dataset.key.split(" ");
    const other = box(`${vol} ${i} ${what === "name" ? "no" : "name"}`)!;
    if (el.value.trim() && !other.value.trim()) other.focus();
    else read(Number(vol), Number(i));
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b === again) {
      view = after(OPENING);
      draw();
      again.hidden = true;
    } else if ("stop" in b.dataset) act({ do: "kill" });
    else if (b.dataset.clear) {
      const [vol, i] = b.dataset.clear.split(" ").map(Number);
      act({ do: "rm", at: { vol, name: view.state.rows[vol][i].name } });
      box(`${vol} ${i} name`)?.focus();
    }
  });
  enable(root);
  return {
    apply: (lines) => {
      view = after(lines === "start" ? "" : lines);
      if (lines === "start") view.note = "logger is writing to app.log, and nothing has been deleted yet.";
      draw();
    },
    target: () => part(root, "v0"),
  };
});
