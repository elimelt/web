// Browser side. The machine is rebuilt from the recordings on the first use;
// every change runs it for one more stretch, a frame at a time.

import { define, enable, part } from "#lib/figure.ts";
import type { Policy, Program } from "./model.ts";
import { unpack } from "./programs.ts";
import { barsHtml, chartHtml, POLICIES, statusHtml } from "./render.ts";
import { opening, type Session } from "./session.ts";

const REFS = "/systems/research/design-principles/locality-principle-experiments/refs.bin.gz";

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes; // a server may have unpacked it
  const stream = new DecompressionStream("gzip");
  const writer = stream.writable.getWriter();
  void writer.write(bytes as Uint8Array<ArrayBuffer>);
  void writer.close();
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

async function load(): Promise<Program[]> {
  const r = await fetch(REFS);
  if (!r.ok) throw new Error(`${REFS}: ${r.status}`);
  return unpack(await gunzip(new Uint8Array(await r.arrayBuffer())));
}

const frame = () => new Promise((done) => requestAnimationFrame(done));

define("locality-machine", (root) => {
  const chips = [...root.querySelectorAll<HTMLButtonElement>('button[name="program"]')];
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="policy"]')];
  const fast = part<HTMLInputElement>(root, "fast");
  const more = part<HTMLButtonElement>(root, "in");
  const fewer = part<HTMLButtonElement>(root, "out");
  let programs: Promise<Program[]> | null = null;
  let session: Session | null = null;
  let work: Promise<void> = Promise.resolve();

  const draw = (s: Session) => {
    const v = s.view();
    const count = v.jobs.filter((j) => j.running).length;
    part(root, "chart").innerHTML = chartHtml(v);
    part(root, "bars").innerHTML = barsHtml(v);
    part(root, "status").textContent = statusHtml(v);
    chips.forEach((c, i) => c.setAttribute("aria-pressed", String(v.jobs[i].running)));
    for (const r of radios) r.checked = r.value === v.policy;
    fast.checked = v.fast;
    more.disabled = count === v.jobs.length;
    fewer.disabled = count === 0;
  };

  const start = async (): Promise<Session> => {
    programs ??= load();
    programs.catch(() => (programs = null)); // so that the next press tries again
    const run = opening(await programs);
    for (;;) {
      const step = run.next();
      if (step.done) return step.value;
      await frame();
    }
  };

  /** Applies one change and runs on. `fresh` begins from the opening state again. */
  const change = (edit: (s: Session) => string | void, fresh = false, stretches = 1) => {
    work = work
      .then(async () => {
        root.setAttribute("aria-busy", "true");
        if (fresh) session = null;
        session ??= await start();
        let note = edit(session) ?? "";
        for (let k = 0; k < stretches; k++, note = "") {
          session.stretch(note);
          draw(session);
          await frame();
        }
      })
      .catch((e) => {
        part(root, "status").textContent = "The recordings did not load, so the machine stands still. Press again to retry.";
        part(root, "status").classList.remove("lm-sr");
        console.warn(e);
      })
      .finally(() => root.removeAttribute("aria-busy"));
  };
  const count = (s: Session) => s.machine.jobs.filter((j) => j.running).length;
  const setPolicy = (s: Session, value: Policy) => {
    s.machine.policy = value;
    return POLICIES.find((p) => p.value === value)!.note;
  };
  const setFast = (s: Session, on: boolean) => {
    s.fast = on;
    return on ? "disk 2×" : "disk 1×";
  };

  chips.forEach((c, i) => c.addEventListener("click", () => change((s) => s.toggle(i))));
  more.addEventListener("click", () => change((s) => s.running(count(s) + 1)));
  fewer.addEventListener("click", () => change((s) => s.running(count(s) - 1)));
  for (const r of radios) r.addEventListener("change", () => change((s) => setPolicy(s, r.value as Policy)));
  fast.addEventListener("change", () => {
    const on = fast.checked;
    change((s) => setFast(s, on));
  });
  enable(root);

  return {
    /** From the opening state: a number of programs, a policy, "fast", or several of these. */
    apply(state) {
      change(
        (s) => {
          let note = "";
          for (const word of state.split(" ")) {
            if (word === "fast") note = setFast(s, true);
            else if (/^\d+$/.test(word)) s.running(Number(word));
            else note = setPolicy(s, word as Policy);
          }
          return note;
        },
        true,
        2,
      );
    },
  };
});
