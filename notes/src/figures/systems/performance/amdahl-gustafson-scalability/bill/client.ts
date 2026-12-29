// Browser side: the top edge of the box can be pulled, or moved with the keys.

import { define, eachFrame, enable, part } from "#lib/figure.ts";
import { MAX_CORES, tidy, type Job } from "./model.ts";
import { CROWDED, OPENING, coresText, dots, dotsShown, places, plate, said, track } from "./render.ts";

define("amdahl-bill", (root) => {
  const crowded = root.hasAttribute("data-crowded");
  let job: Job = { ...(crowded ? CROWDED : OPENING) };
  const handle = part(root, "handle");
  const stage = part(root, "stage");
  const field = part<HTMLInputElement>(root, crowded ? "each" : "serial");
  const grow = [...root.querySelectorAll<HTMLButtonElement>('button[name="grow"]')];

  const draw = eachFrame(() => {
    for (const [name, style] of Object.entries(places(job))) Object.assign(part(root, name).style, style);
    part(root, "track").setAttribute("d", track(job));
    part(root, "plate").innerHTML = plate(job);
    part(root, "tag").textContent = coresText(job.cores);
    handle.setAttribute("aria-valuenow", String(job.cores));
    handle.setAttribute("aria-valuetext", said(job));
    for (const b of grow) b.setAttribute("aria-pressed", String(b.value === job.grow));
    if (crowded) return;
    part(root, "dots").innerHTML = dots(job);
    root.classList.toggle("ab-time", job.grow === "time");
    root.classList.toggle("ab-unmeasured", !dotsShown(job));
  });
  const set = (change: Partial<Job>) => {
    job = tidy({ ...job, ...change });
    draw();
  };

  for (const b of grow) b.addEventListener("click", () => set({ grow: b.value as Job["grow"] }));
  field.addEventListener("input", () => {
    if (field.value !== "") set({ [field.name]: field.valueAsNumber });
  });
  field.addEventListener("change", () => (field.value = String(job[field.name as "serial" | "each"])));

  const KEYS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 8, PageDown: -8, Home: -MAX_CORES, End: MAX_CORES };
  handle.addEventListener("keydown", (event) => {
    if (!(event.key in KEYS)) return;
    event.preventDefault();
    set({ cores: job.cores + KEYS[event.key] });
  });
  handle.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    handle.setPointerCapture(event.pointerId);
    const box = stage.getBoundingClientRect();
    // Keep the distance between the finger and the edge.
    const grip = event.clientY - (box.bottom - (job.cores / MAX_CORES) * box.height);
    root.classList.add("ab-pulling");
    const move = (e: PointerEvent) => {
      const now = stage.getBoundingClientRect();
      set({ cores: ((now.bottom - (e.clientY - grip)) / now.height) * MAX_CORES });
    };
    const drop = () => {
      root.classList.remove("ab-pulling");
      handle.removeEventListener("pointermove", move);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("lostpointercapture", drop, { once: true });
  });
  enable(root);

  return {
    // "cores serial grow", or "cores each" for the crowded job.
    apply(state) {
      const [cores, second, how] = state.split(" ");
      field.value = second;
      set({ cores: Number(cores), [field.name]: Number(second), ...(how ? { grow: how as Job["grow"] } : {}) });
    },
  };
});
