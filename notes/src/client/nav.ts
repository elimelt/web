// The tree of notes: a column beside the page in a wide window, a sheet that the
// menu button opens in any other.
const root = document.documentElement;
const nav = document.getElementById("nav")!;
const menu = document.querySelector<HTMLButtonElement>(".menu")!;
const wide = matchMedia("(min-width: 1280px)");
const column = (): boolean => wide.matches && !root.classList.contains("full");
const calm = matchMedia("(prefers-reduced-motion: reduce)");

const state = () => menu.setAttribute("aria-expanded", String(column() ? root.dataset.nav !== "closed" : nav.matches(":popover-open")));
menu.addEventListener("click", (event) => {
  if (!column()) return;
  event.preventDefault();
  if (root.dataset.nav === "closed") delete root.dataset.nav;
  else root.dataset.nav = "closed";
  localStorage.setItem("nav", root.dataset.nav ?? "open");
  state();
});
wide.addEventListener("change", () => {
  if (nav.matches(":popover-open")) nav.hidePopover();
  state();
});
nav.addEventListener("toggle", () => {
  state();
  if (!nav.matches(":popover-open")) return;
  const here = nav.querySelector("[aria-current]");
  if (here) nav.scrollTop += here.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientHeight * 0.3;
});
state();

// ---- Folders the page came without

type Row = [title: string, url: string, children?: Row[]];
let all: Promise<Row[]> | undefined;
const load = (): Promise<Row[]> => (all ??= fetch("/static/tree.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))));
const find = (list: Row[], url: string): Row | undefined => {
  for (const r of list) {
    if (r[1] === url) return r;
    const below = r[2] && url.startsWith(r[1]) ? find(r[2], url) : undefined;
    if (below) return below;
  }
};
const chevron = nav.querySelector("button svg");
function branch(list: Row[]): HTMLUListElement {
  const ul = document.createElement("ul");
  for (const [title, url, children] of list) {
    const li = document.createElement("li"), row = document.createElement("div"), a = document.createElement("a");
    row.className = children ? "row folder" : "row";
    a.href = url;
    a.textContent = title;
    row.append(a);
    if (children) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.branch = url;
      b.setAttribute("aria-expanded", "false");
      b.setAttribute("aria-label", `Show what is in ${title}`);
      b.append(chevron!.cloneNode(true));
      row.append(b);
    }
    li.append(row);
    ul.append(li);
  }
  return ul;
}

nav.addEventListener("pointerenter", () => void load().catch(() => (all = undefined)), { once: true });
nav.addEventListener("click", async (event) => {
  const target = event.target as Element;
  if (target.closest("a") && nav.matches(":popover-open")) nav.hidePopover();
  const button = target.closest<HTMLButtonElement>("button[data-branch]");
  if (!button) return;
  const li = button.closest("li")!;
  const open = button.getAttribute("aria-expanded") !== "true";
  let list = li.querySelector<HTMLUListElement>(":scope > ul");
  if (open && !list) {
    try {
      const row = find(await load(), button.dataset.branch!);
      list = li.querySelector<HTMLUListElement>(":scope > ul") ?? branch(row?.[2] ?? []);
      li.append(list);
    } catch {
      // Without the tree's data the folder's own page lists what is in it.
      all = undefined;
      location.href = button.dataset.branch!;
      return;
    }
  }
  if (list) list.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
  if (open && list && !calm.matches) list.animate([{ opacity: 0, transform: "translateY(-3px)" }, { opacity: 1, transform: "none" }], { duration: 140, easing: "ease-out" });
});

// ---- The section being read

const sections = [...nav.querySelectorAll<HTMLAnchorElement>(".sections a")];
if (sections.length) {
  const heads = sections.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))!);
  let frame = 0;
  const mark = () => {
    frame = 0;
    const now = heads.findLastIndex((h) => h.getBoundingClientRect().top < innerHeight * 0.3);
    sections.forEach((a, i) => (i === now ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  };
  addEventListener("scroll", () => (frame ||= requestAnimationFrame(mark)), { passive: true });
  mark();
}

// ---- On a small screen the bar steps aside while reading on, and comes back on the way up

let last = scrollY;
addEventListener("scroll", () => {
  const y = Math.max(0, scrollY), by = y - last;
  if (Math.abs(by) < 6) return;
  last = y;
  if (by > 0 && y > 90) root.dataset.bar = "away";
  else if (by < 0) delete root.dataset.bar;
}, { passive: true });

// ---- The small graph names the note under the pointer

const near = document.querySelector<HTMLElement>(".near");
const words = near?.querySelector<HTMLElement>("[data-words]");
if (near && words) {
  near.addEventListener("pointerover", (event) => {
    const name = (event.target as Element).closest<SVGAElement>("a[data-name]")?.dataset.name;
    words.textContent = name ?? words.dataset.words!;
    near.toggleAttribute("data-named", !!name);
  });
  near.addEventListener("pointerleave", () => {
    words.textContent = words.dataset.words!;
    near.removeAttribute("data-named");
  });
}

export {};
