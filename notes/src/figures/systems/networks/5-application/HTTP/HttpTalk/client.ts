// Browser side: the reader edits a request, sends it or loses it on the way,
// and the server in model.ts answers.

import { define, enable, part } from "#lib/figure.ts";
import { ana, fixLength, play, SCENES, send, write, type Fate, type Scene, type State } from "./model.ts";
import { draftOf, parts } from "./render.ts";

define("http-talk", (root) => {
  const box = part<HTMLTextAreaElement>(root, "request");
  const now = () => new Date().toUTCString();
  const opening = root.dataset.scene as Scene;
  let state: State = play(opening, now());
  let sent = state.draft;
  let before = box.value;

  // A reply belongs to the request that got it, so it fades once the box holds another.
  const fade = () => root.classList.toggle("ht-old", state.log.length > 0 && box.value !== sent);
  const draw = () => {
    const p = parts(state);
    for (const name of ["reply", "why", "holds", "log"] as const) part(root, name).innerHTML = p[name];
    if (box.value !== state.draft) box.value = state.draft;
    before = box.value;
    fade();
  };
  const go = (fate: Fate) => {
    state.draft = box.value;
    send(state, fate, now());
    sent = state.draft;
    draw();
  };
  const set = (scene: Scene) => {
    state = play(scene, now());
    sent = state.draft;
    draw();
  };

  box.addEventListener("input", () => {
    const fixed = fixLength(before, box.value);
    if (fixed !== box.value) {
      const shift = fixed.length - box.value.length;
      const [a, b] = [box.selectionStart, box.selectionEnd];
      box.value = fixed;
      box.setSelectionRange(a + shift, b + shift);
    }
    state.draft = before = box.value;
    fade();
  });
  root.addEventListener("click", (event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.name === "send") go("ok");
    else if (b.name === "lose-request") go("request lost");
    else if (b.name === "lose-reply") go("reply lost");
    else if (b.name === "over") set(opening === "get" ? "get" : "ask again");
    else if (b.name === "ana") {
      state.draft = box.value;
      ana(state);
      draw();
    } else if (b.name === "draft" && draftOf(b.value)) {
      write(state, b.value);
      draw();
    }
  });
  box.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      go("ok");
    }
  });
  enable(root);
  draw();
  return {
    apply(scene) {
      if (scene in SCENES) set(scene as Scene);
    },
  };
});
