// Browser side of the map: the copy runs in real time until the reader stops
// the machine, and the stop lasts as long as it would.

import { define, enable, part } from "#lib/figure.ts";
import { Copy, END, SENT, WAITING, pause } from "./model.ts";
import { buttons, opening, plotLabel, plotSvg, readout, type Mode, type Run } from "./render.ts";

define("lm-page-map", (root) => {
  const canvas = part<HTMLCanvasElement>(root, "canvas");
  const map = part(root, "map");
  const plot = part(root, "plot");
  const first = part<HTMLButtonElement>(root, "first");
  const second = part<HTMLButtonElement>(root, "second");
  const say = part(root, "say");
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const ctx = canvas.getContext?.("2d") ?? null;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  let copy = opening();
  let mode: Mode = "held";
  let downSince = 0;
  let last = 0;
  let drawn = 0;
  const runs = new Map<number, Run>([[copy.rate, { rate: copy.rate, line: copy.line, stops: [] }]]);

  // The page's colours, as the three bytes a canvas wants.
  let colours: number[][] = [];
  function readColours(): void {
    if (!ctx) return;
    const style = getComputedStyle(root);
    colours = ["--rule", "--c-blue", "--c-orange"].map((name) => {
      ctx.fillStyle = style.getPropertyValue(name).trim();
      const hex = String(ctx.fillStyle);
      return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    });
  }
  const image = ctx?.createImageData(canvas.width, canvas.height);
  function paint(): void {
    if (!ctx || !image) return;
    copy.state.forEach((s, i) => {
      const c = colours[s === WAITING ? 0 : s === SENT ? 1 : 2];
      image.data[4 * i] = c[0];
      image.data[4 * i + 1] = c[1];
      image.data[4 * i + 2] = c[2];
      image.data[4 * i + 3] = 255;
    });
    ctx.putImageData(image, 0, 0);
  }
  /** A whole number of screen pixels for each dot, or the pattern shows stripes. */
  function fit(): void {
    const room = map.parentElement!.clientWidth;
    if (!room) return;
    const ratio = devicePixelRatio || 1;
    const dots = Math.max(1, Math.floor((Math.min(room, 384) * ratio) / canvas.width));
    map.style.width = `${(dots * canvas.width) / ratio}px`;
  }

  function draw(): void {
    paint();
    const r = readout(copy, mode, copy.t - downSince);
    part(root, "big").innerHTML = r.big;
    part(root, "small").textContent = r.small;
    const all = [...runs.values()];
    plot.innerHTML = plotSvg(all, copy.rate);
    const [a, b] = buttons(mode, copy.t);
    if (first.textContent !== a) first.textContent = a;
    if (second.textContent !== b) second.textContent = b;
    second.style.visibility = b ? "visible" : "hidden";
    first.setAttribute("aria-disabled", String(mode === "down"));
    for (const x of radios) x.checked = Number(x.value) === copy.rate;
    root.classList.toggle("pm-stopped", mode === "down");
  }

  const run = (): Run => runs.get(copy.rate)!;
  function begin(rate: number): void {
    copy = new Copy(rate, 1 + Math.floor(Math.random() * 1e9));
    runs.set(rate, { rate, line: copy.line, stops: runs.get(rate)?.stops.slice(-4) ?? [] });
  }
  function announce(): void {
    const r = readout(copy, mode, copy.t - downSince);
    say.innerHTML = `${r.big}. ${r.small}`;
    plot.setAttribute("aria-label", plotLabel([...runs.values()]));
  }
  function go(next: Mode): void {
    const ticking = mode === "copying" || mode === "down";
    mode = next;
    if (next === "held" || next === "moved") announce();
    draw();
    if (!ticking && (next === "copying" || next === "down")) {
      last = performance.now();
      requestAnimationFrame(frame);
    }
  }
  function stop(): void {
    copy.stop();
    downSince = copy.t;
    run().stops.push({ t: copy.t, left: copy.left });
    go(copy.moved ? "moved" : "down");
  }

  function frame(now: number): void {
    if (mode !== "copying" && mode !== "down") return;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    copy.run(mode === "copying" ? Math.min(dt, END - copy.t) : Math.min(dt, pause(copy.left) + 0.001));
    if (copy.moved) go("moved");
    else if (mode === "copying" && copy.t >= END - 0.001) go("held");
    else if (now - drawn > (calm.matches ? 400 : 30)) {
      drawn = now;
      draw();
    }
    requestAnimationFrame(frame);
  }

  first.addEventListener("click", () => {
    if (mode === "down") return;
    if (mode === "moved") {
      begin(copy.rate);
      go("copying");
    } else stop();
  });
  second.addEventListener("click", () => {
    if (mode === "copying") {
      copy.run(Math.min(5, END - copy.t));
      draw();
    } else if (mode === "held") {
      if (copy.t >= END - 0.01) begin(copy.rate);
      go("copying");
    }
  });
  for (const r of radios)
    r.addEventListener("change", () => {
      if (!r.checked) return;
      begin(Number(r.value));
      mode = mode === "down" ? "held" : mode;
      go("copying");
    });

  if (ctx) {
    readColours();
    canvas.hidden = false;
    for (const img of root.querySelectorAll("img")) img.remove();
    new MutationObserver(() => {
      readColours();
      paint();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }
  fit();
  addEventListener("resize", fit);
  enable(root);
  draw();

  return {
    /** "12000@20" shows that machine 20 s in; "12000!20" stops it there. */
    apply(state) {
      const m = /^(\d+)([@!])([\d.]+)$/.exec(state);
      if (!m) return;
      begin(Number(m[1]));
      copy.run(Math.min(Number(m[3]), END));
      if (m[2] === "!") {
        copy.stop();
        run().stops.push({ t: copy.t, left: copy.left });
        copy.run(pause(copy.left) + 0.05);
        mode = "held";
        go("moved");
      } else {
        mode = "held";
        go("held");
      }
    },
  };
});
