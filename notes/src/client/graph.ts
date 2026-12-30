// The graph page: the map of the notes, to look over, search and travel.
import type { NotesMap } from "../site/map.ts";
import { atlas, turn, type Atlas, type Scene, type Theme, type View } from "./atlas.ts";

const root = document.documentElement;
const framed = root.classList.contains("framed");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const box = document.querySelector<HTMLElement>(".atlas")!;
const canvas = box.querySelector("canvas")!;
const ctx = canvas.getContext("2d")!;
const said = box.querySelector<HTMLElement>(".said")!;
const card = box.querySelector<HTMLElement>(".atlas-card")!;
const finder = box.querySelector<HTMLElement>(".atlas-find")!;
const input = finder.querySelector("input")!;
const hits = finder.querySelector("ol")!;

const data: Promise<NotesMap> = fetch("/static/map.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
Promise.all([data, document.fonts.load('italic 400 16px "IBM Plex Serif"'), document.fonts.load('400 12px "IBM Plex Sans Variable"')]).then(([map]) => start(map)).catch((error) => {
  console.error(error);
  said.textContent = "The map couldn't be loaded.";
  said.classList.add("shown");
});

function start(flat: NotesMap): void {
  let map = flat;
  let art: Atlas;
  let width = 0, height = 0, theme: Theme;
  const view: View = { x: 0, y: 0, k: 1 };
  let pointed = -1, chosen = -1, focus = -1, lit = 0, only: Set<number> | null = null;

  // ---- Drawing

  let frame = 0;
  const redraw = () => (frame ||= requestAnimationFrame(tick));
  let before = 0;
  function tick(now: number): void {
    frame = 0;
    const step = Math.min(50, now - before || 16);
    before = now;
    let more = false;
    const want = pointed >= 0 ? pointed : chosen;
    if (want >= 0 && want !== focus) (focus = want), (lit = calm.matches ? 1 : Math.max(lit, 0.45));
    const goal = want >= 0 ? 1 : 0;
    if (lit !== goal) {
      lit = calm.matches ? goal : goal ? Math.min(1, lit + step / 130) : Math.max(0, lit - step / 180);
      if (!lit) focus = -1;
      more = lit !== goal;
    }
    if (flight) more = flight(now) || more;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const scene: Scene = { view, width, height, fit: fit().k, focus, chosen, lit, only, plain: framed && width < 460 };
    art.draw(ctx, scene, theme);
    if (more) redraw();
    else before = 0;
  }

  const paint = () => {
    const css = getComputedStyle(root), v = (name: string) => css.getPropertyValue(name).trim();
    theme = { dark: root.dataset.theme === "dark", ink: v("--ink"), quiet: v("--ink-3"), paper: v("--paper"), sans: v("--sans"), serif: v("--serif") };
    redraw();
  };

  // ---- Where the window looks

  /** What the panels leave free. */
  const room = (): { left: number; top: number; right: number; bottom: number } => {
    if (framed) return { left: 8, top: 8, right: width - 8, bottom: height - 8 };
    const narrow = width < 760, open = !card.hidden;
    return narrow
      ? { left: 6, top: finder.offsetHeight + 14, right: width - 6, bottom: height - (open ? card.offsetHeight + 14 : 18) }
      : { left: 24, top: 24, right: width - (open ? card.offsetWidth + 36 : 24), bottom: height - 20 };
  };
  const over = (x0: number, y0: number, x1: number, y1: number, most: number): View => {
    const r = room(), w = r.right - r.left, h = Math.max(80, r.bottom - r.top);
    const k = Math.min(most, w / (x1 - x0), h / (y1 - y0));
    return { k, x: r.left + w / 2 - ((x0 + x1) / 2) * k, y: r.top + h / 2 - ((y0 + y1) / 2) * k };
  };
  const fit = (): View => over(30, 20, map.width - 30, map.height - 30, 1.6);
  const around = (list: number[], most: number, pad = 90): View => {
    const xs = list.map((i) => map.places[i].x), ys = list.map((i) => map.places[i].y);
    return over(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad, most);
  };

  let flight: ((now: number) => boolean) | null = null;
  let whole = true;
  const go = (to: View, time = 420) => {
    whole = false;
    if (calm.matches || !time) {
      flight = null;
      Object.assign(view, to);
      return redraw();
    }
    const from = { ...view }, cx = width / 2, cy = height / 2;
    // Travel in the map's own measure, so that zoom and place change together.
    const a = { x: (cx - from.x) / from.k, y: (cy - from.y) / from.k }, b = { x: (cx - to.x) / to.k, y: (cy - to.y) / to.k };
    let begun = 0;
    flight = (now) => {
      begun ||= now;
      const t = Math.min(1, (now - begun) / time), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      view.k = from.k * (to.k / from.k) ** e;
      const share = Math.abs(to.k - from.k) < 1e-3 ? e : (view.k - from.k) / (to.k - from.k) * (to.k / view.k);
      view.x = cx - (a.x + (b.x - a.x) * share) * view.k;
      view.y = cy - (a.y + (b.y - a.y) * share) * view.k;
      if (t < 1) return true;
      Object.assign(view, to);
      flight = null;
      return false;
    };
    redraw();
  };
  const zoom = (by: number, cx = width / 2, cy = height / 2, time = 0) => {
    const k = Math.min(6, Math.max(fit().k * 0.7, view.k * by));
    go({ k, x: cx - ((cx - view.x) / view.k) * k, y: cy - ((cy - view.y) / view.k) * k }, time);
  };
  const all = (time = 420) => (go(fit(), time), (whole = true));

  // ---- A chosen note

  const near = (px: number, py: number, reach: number): number => {
    let best = -1, least = Infinity;
    map.places.forEach((p, i) => {
      if (only && !only.has(i)) return;
      const d = Math.hypot(p.x * view.k + view.x - px, p.y * view.k + view.y - py) - art.size(i, view.k);
      if (d < reach && d < least) (least = d), (best = i);
    });
    return best;
  };
  const open = (i: number, event?: MouseEvent | KeyboardEvent) => {
    const url = map.places[i].url;
    if (framed) window.open(url, "_top", "noopener");
    else if (event && (event.metaKey || event.ctrlKey)) window.open(url, "_blank", "noopener");
    else location.href = url;
  };
  const list = (name: string, of: number[]): Node[] => {
    if (!of.length) return [];
    const h = document.createElement("h3"), ul = document.createElement("ul");
    h.textContent = name;
    for (const i of of.sort((a, b) => map.places[a].title.localeCompare(map.places[b].title))) {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.className = "hued";
      paintDot(b, map.places[i].region);
      b.textContent = map.places[i].title;
      b.addEventListener("click", () => (choose(i, true), card.querySelector<HTMLElement>("a")?.focus({ preventScroll: true })));
      b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && ((pointed = i), redraw()));
      b.addEventListener("pointerleave", () => ((pointed = -1), redraw()));
      li.append(b);
      ul.append(li);
    }
    return [h, ul];
  };
  const paintDot = (el: HTMLElement, region: number) => {
    el.style.setProperty("--l", map.regions[region].hue.light);
    el.style.setProperty("--d", map.regions[region].hue.dark);
  };
  function choose(i: number, travel = false): void {
    pointed = -1;
    chosen = i;
    if (i < 0) {
      card.hidden = true;
      said.textContent = "";
      box.classList.remove("chosen");
      return void redraw();
    }
    const p = map.places[i], r = map.regions[p.region];
    said.textContent = `${p.title}, in ${r.name}, linked with ${art.near(i).length} ${art.near(i).length === 1 ? "note" : "notes"}`;
    if (!framed) {
      const place = document.createElement("p"), h = document.createElement("h2"), a = document.createElement("a"), about = document.createElement("p"), close = document.createElement("button");
      place.className = "place hued";
      paintDot(place, p.region);
      place.textContent = r.name;
      a.href = p.url;
      a.textContent = p.title;
      h.append(a);
      about.className = "about-it";
      about.textContent = p.about;
      close.type = "button";
      close.className = "close";
      close.setAttribute("aria-label", "Close");
      close.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>';
      close.addEventListener("click", () => (choose(-1), canvas.focus({ preventScroll: true })));
      const to = [...new Set(map.links.filter(([a]) => a === i).map(([, b]) => b))], from = [...new Set(map.links.filter(([, b]) => b === i).map(([a]) => a))];
      const links = document.createElement("div");
      links.className = "links";
      links.append(...list("Links to", to), ...list("Linked from", from));
      card.replaceChildren(close, place, h, about, links);
      card.hidden = false;
      card.scrollTop = 0;
      box.classList.add("chosen");
    }
    const here = room(), sx = p.x * view.k + view.x, sy = p.y * view.k + view.y;
    const away = sx < here.left + 40 || sx > here.right - 40 || sy < here.top + 30 || sy > here.bottom - 50;
    if (travel || away) {
      const k = Math.max(view.k, Math.min(1.7, fit().k * 3.2));
      const cx = (here.left + here.right) / 2, cy = (here.top + here.bottom) / 2;
      go({ k: travel ? k : view.k, x: cx - p.x * (travel ? k : view.k), y: cy - p.y * (travel ? k : view.k) }, 560);
    }
    redraw();
  }

  // ---- Pointer: drag, pinch, wheel, press

  const held = new Map<number, { x: number; y: number }>();
  let moved = 0, spread = 0;
  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    held.set(e.pointerId, at(e));
    if (held.size === 1) moved = 0;
    if (held.size === 2) {
      const [a, b] = [...held.values()];
      spread = Math.hypot(a.x - b.x, a.y - b.y);
      moved = 99;
    }
    flight = null;
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = at(e), was = held.get(e.pointerId);
    if (!was) {
      if (e.pointerType !== "mouse") return;
      const i = near(p.x, p.y, 12);
      canvas.style.cursor = i >= 0 ? "pointer" : "";
      if (i !== pointed) (pointed = i), redraw();
      return;
    }
    if (held.size === 2) {
      const [a, b] = [...held.entries()].map(([id, q]) => (id === e.pointerId ? p : q));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, now = Math.hypot(a.x - b.x, a.y - b.y);
      view.x += (p.x - was.x) / 2;
      view.y += (p.y - was.y) / 2;
      zoom(now / (spread || now), mid.x, mid.y);
      spread = now;
    } else {
      moved += Math.hypot(p.x - was.x, p.y - was.y);
      if (moved > 4) {
        view.x += p.x - was.x;
        view.y += p.y - was.y;
        whole = false;
        pointed = -1;
        canvas.style.cursor = "grabbing";
        redraw();
      }
    }
    held.set(e.pointerId, p);
  });
  const drop = (e: PointerEvent) => {
    const was = held.delete(e.pointerId);
    canvas.style.cursor = "";
    if (!was || e.type !== "pointerup" || moved > 4 || held.size) return;
    const p = at(e), i = near(p.x, p.y, e.pointerType === "mouse" ? 12 : 22);
    // In a frame there is no card: a press opens the note, on a touch screen the second one.
    if (i >= 0 && (framed ? e.pointerType === "mouse" || i === chosen : i === chosen)) open(i, e);
    else choose(i);
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  canvas.addEventListener("pointerleave", () => {
    if (pointed >= 0) (pointed = -1), redraw();
  });
  canvas.addEventListener("wheel", (e) => {
    // The page around a frame keeps its own scrolling.
    if (framed && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const p = at(e), notch = e.deltaMode ? 24 : 1;
    zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * notch)) * (e.ctrlKey ? 0.012 : 0.0035)), p.x, p.y);
  }, { passive: false });
  canvas.addEventListener("dblclick", (e) => {
    const p = at(e);
    if (near(p.x, p.y, 12) < 0) zoom(1.8, p.x, p.y, 260);
  });
  box.querySelector(".atlas-zoom")!.addEventListener("click", (e) => {
    const how = (e.target as Element).closest<HTMLElement>("[data-zoom]")?.dataset.zoom;
    if (how === "all") (choose(-1), pick(null), all());
    else if (how) zoom(how === "in" ? 1.6 : 1 / 1.6, width / 2, height / 2, 220);
  });

  // ---- Keyboard

  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  canvas.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const way = ARROWS[e.key];
    if (way) {
      if (chosen < 0) choose(near(width / 2, height / 2, Infinity));
      else {
        const p = map.places[chosen];
        let best = -1, least = Infinity;
        map.places.forEach((q, i) => {
          if (only && !only.has(i)) return;
          const dx = q.x - p.x, dy = q.y - p.y, on = dx * way[0] + dy * way[1], off = Math.abs(dx * way[1] + dy * way[0]);
          if (i !== chosen && on > 0 && off < on * 1.4 && on + off * 1.6 < least) (least = on + off * 1.6), (best = i);
        });
        if (best >= 0) choose(best);
      }
    } else if (e.key === "Enter" && chosen >= 0) open(chosen, e);
    else if (e.key === "+" || e.key === "=") zoom(1.5, width / 2, height / 2, 200);
    else if (e.key === "-") zoom(1 / 1.5, width / 2, height / 2, 200);
    else if (e.key === "0") all();
    else return;
    e.preventDefault();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.target === input) return;
    if (chosen >= 0) (choose(-1), canvas.focus({ preventScroll: true }));
    else if (only) pick(null);
  });

  // ---- One subject

  const buttons = [...box.querySelectorAll<HTMLButtonElement>("[data-subject]")];
  function pick(subject: string | null): void {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.subject === subject)));
    only = subject ? new Set(map.places.flatMap((p, i) => (map.regions[p.region].subject === subject ? [i] : []))) : null;
    redraw();
  }
  buttons.forEach((b) => b.addEventListener("click", () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    choose(-1);
    pick(on ? b.dataset.subject! : null);
    if (on) go(around([...only!], 1.5));
    else all();
  }));

  // ---- Find

  let row = 0;
  const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s]/g, " ");
  const names = map.places.map((p) => plain(p.title)), abouts = map.places.map((p) => plain(`${p.about} ${map.regions[p.region].name}`));
  const mark = (k: number) => {
    const items = [...hits.children];
    if (!items.length) return;
    row = (k + items.length) % items.length;
    items.forEach((el, i) => el.setAttribute("aria-selected", String(i === row)));
    items[row].scrollIntoView({ block: "nearest" });
    pointed = Number((items[row] as HTMLElement).dataset.i);
    redraw();
  };
  const shut = () => {
    hits.hidden = true;
    input.setAttribute("aria-expanded", "false");
    pointed = -1;
    redraw();
  };
  const take = (i: number) => {
    shut();
    input.value = "";
    pick(null);
    choose(i, true);
    canvas.focus({ preventScroll: true });
  };
  input.addEventListener("input", () => {
    const words = plain(input.value).split(/\s+/).filter(Boolean);
    if (!words.length) return shut();
    const found = names
      .map((n, i) => {
        if (!words.every((w) => n.includes(w) || abouts[i].includes(w))) return { i, score: 0 };
        return { i, score: words.reduce((s, w) => s + (n.startsWith(w) ? 5 : n.includes(` ${w}`) ? 4 : n.includes(w) ? 2 : 0.5), 0) + art.near(i).length / 50 };
      })
      .filter((f) => f.score).sort((a, b) => b.score - a.score).slice(0, 8);
    hits.replaceChildren(...found.map(({ i }) => {
      const li = document.createElement("li"), where = document.createElement("small");
      li.role = "option";
      li.dataset.i = String(i);
      li.className = "hued";
      paintDot(li, map.places[i].region);
      li.textContent = map.places[i].title;
      where.textContent = map.regions[map.places[i].region].name;
      li.append(where);
      li.addEventListener("pointerdown", (e) => e.preventDefault());
      li.addEventListener("click", () => take(i));
      return li;
    }));
    if (!found.length) {
      const li = document.createElement("li");
      li.className = "none";
      li.textContent = "No note by that name.";
      hits.replaceChildren(li);
    }
    hits.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (found.length) mark(0);
    else (pointed = -1), redraw();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") mark(row + 1);
    else if (e.key === "ArrowUp") mark(row - 1);
    else if (e.key === "Enter" && !hits.hidden && (hits.children[row] as HTMLElement)?.dataset.i) take(Number((hits.children[row] as HTMLElement).dataset.i));
    else if (e.key === "Escape") (shut(), (input.value = ""));
    else return;
    e.preventDefault();
  });
  input.addEventListener("blur", shut);

  // ---- Size, theme, and where to begin

  let sized = false;
  new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const middle = sized ? { x: (width / 2 - view.x) / view.k, y: (height / 2 - view.y) / view.k } : null;
    width = r.width;
    height = r.height;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const tall = height > width * 1.1;
    const side = tall !== !!map.turned || !art;
    if (side) (map = tall ? turn(flat) : flat), (art = atlas(map));
    if (!sized) begin();
    else if (whole || side) all(0);
    else if (middle) (view.x = width / 2 - middle.x * view.k), (view.y = height / 2 - middle.y * view.k);
    sized = true;
    redraw();
  }).observe(canvas);

  function begin(): void {
    paint();
    all(0);
    const from = new URLSearchParams(location.search).get("at");
    if (!from) return;
    const i = map.places.findIndex((p) => p.url === from);
    if (i >= 0) return choose(i, true);
    const own = map.places.flatMap((p, k) => (from.endsWith("/") && p.url.startsWith(from) ? [k] : []));
    if (own.length && own.length < map.places.length) (only = new Set(own)), go(around(own, 1.7), 560);
  }
  document.addEventListener("themechange", paint);
  box.classList.add("ready");
}
