// Search: a dialog. Notes found by name are there at once; places inside notes
// follow from a Pagefind index that loads when the dialog is first wanted.
// Before anything is typed it offers the notes read last.
import { match, notes, type Known } from "./find.ts";
import { read } from "./read.ts";

type Hit = { url: string; excerpt: string; meta: { title: string }; sub_results: { url: string; excerpt: string }[] };
type Pagefind = { init(): Promise<void>; debouncedSearch(q: string, o?: object, ms?: number): Promise<{ results: { data(): Promise<Hit> }[] } | null> };

let engine: Promise<Pagefind> | undefined;
const load = (): Promise<Pagefind> =>
  (engine ??= import(/* @vite-ignore */ `${location.origin}/pagefind/pagefind.js`).then(async (m: Pagefind) => {
    await m.init();
    return m;
  }));
const warm = () => {
  void notes().catch(() => {});
  void load().catch(() => {});
};

const dialog = document.createElement("dialog");
dialog.className = "search";
dialog.setAttribute("aria-label", "Search the notes");
dialog.innerHTML = `<div class="ask"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.5 10.5 3.6 3.6"/></svg><input type="search" placeholder="Search the notes" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="search-hits" aria-autocomplete="list" aria-label="Search the notes"><button type="button">Close</button></div>
<div class="hits" id="search-hits" role="listbox" aria-label="Notes found"></div>
<p class="keys" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> to choose</span><span><kbd>↵</kbd> to open</span><span><kbd>esc</kbd> to close</span></p>
<p class="told" role="status"></p>`;
document.body.append(dialog);
const input = dialog.querySelector("input")!;
const hits = dialog.querySelector<HTMLElement>(".hits")!;
const told = dialog.querySelector<HTMLElement>(".told")!;
let at = 0;

const items = (): HTMLAnchorElement[] => [...hits.querySelectorAll("a")];
function select(i: number, look = true): void {
  const all = items();
  input.removeAttribute("aria-activedescendant");
  if (!all.length) return;
  at = (i + all.length) % all.length;
  all.forEach((el, k) => el.setAttribute("aria-selected", String(k === at)));
  input.setAttribute("aria-activedescendant", all[at].id);
  if (!look) return;
  if (at === 0) hits.scrollTop = 0;
  else all[at].scrollIntoView({ block: "nearest" });
}

const clean = (url: string): string => url.replace(/index\.html$/, "").replace(/\.html(?=#|$)/, "");
let count = 0;
interface Row { url: string; title: string; where?: string; words?: string; html?: string; light?: string; dark?: string }
function row(r: Row): HTMLElement {
  const a = document.createElement("a"), title = document.createElement("b");
  a.href = r.url;
  a.id = `hit-${count++}`;
  a.setAttribute("role", "option");
  a.tabIndex = -1;
  if (r.light) a.classList.add("hued"), a.style.setProperty("--l", r.light), a.style.setProperty("--d", r.dark!);
  title.textContent = r.title;
  a.append(title);
  if (r.where) {
    const place = document.createElement("span");
    place.className = "where";
    place.textContent = r.where;
    a.append(place);
  }
  if (r.words || r.html) {
    const p = document.createElement("p");
    // Pagefind's excerpts are the notes' own text with <mark> around what was found.
    if (r.html) p.innerHTML = r.html;
    else p.textContent = r.words!;
    a.append(p);
  }
  return a;
}
function group(name: string, rows: Row[]): HTMLElement {
  const box = document.createElement("div"), h = document.createElement("h2");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", name);
  h.textContent = name;
  h.setAttribute("aria-hidden", "true");
  box.append(h, ...rows.map(row));
  return box;
}
const byName = (n: Known): Row => ({ url: n.url, title: n.title, where: n.where, words: n.about, light: n.light, dark: n.dark });
function say(words: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "none";
  p.textContent = words;
  return p;
}

async function start(): Promise<void> {
  const list = await notes().catch(() => [] as Known[]);
  if (input.value.trim()) return;
  const by = new Map(list.map((n) => [n.url, n]));
  const last = read().filter((url) => url !== location.pathname && by.has(url)).slice(0, 5).map((url) => ({ ...byName(by.get(url)!), words: undefined }));
  const parts = list.filter((n) => /^\/[^/]+\/$/.test(n.url)).map((n) => ({ ...byName(n), where: undefined }));
  hits.replaceChildren(...(last.length ? [group("Read lately", last)] : []), ...(last.length ? [] : [group("Subjects", parts)]));
  told.textContent = "";
  select(0);
}

async function run(): Promise<void> {
  const q = input.value.trim();
  if (!q) return start();
  const list = await notes().catch(() => [] as Known[]);
  if (input.value.trim() !== q) return;
  const named = match(q, list).slice(0, 6);
  const first = named.length ? [group("Notes", named.map(byName))] : [];
  // What was found inside notes for the last letter stays until this one's is in, so that nothing jumps.
  const old = hits.querySelector("[data-inside]");
  hits.replaceChildren(...first, ...(old ? [old] : first.length ? [] : [say("Looking inside the notes…")]));
  select(0);

  let rows: Row[] = [];
  try {
    const found = await (await load()).debouncedSearch(q, {}, 120);
    if (!found || input.value.trim() !== q) return;
    const by = new Map(list.map((n) => [n.url, n]));
    const taken = new Set(named.map((n) => n.url));
    const pages = await Promise.all(found.results.slice(0, 14).map((r) => r.data()));
    if (input.value.trim() !== q) return;
    rows = pages.filter((h) => !taken.has(clean(h.url))).slice(0, 8).map((h) => {
      // Straight to the section that matches best.
      const sub = h.sub_results.find((s) => s.url.includes("#") && s.excerpt === h.excerpt);
      const n = by.get(clean(h.url));
      return { url: clean(sub?.url ?? h.url), title: h.meta.title, where: n?.where, html: h.excerpt, light: n?.light, dark: n?.dark };
    });
  } catch {
    if (!named.length) hits.replaceChildren(say("The search index couldn't be loaded. Try again in a moment."));
    engine = undefined;
    return;
  }
  const kept = at, top = hits.scrollTop;
  const inside = rows.length ? [group("Inside the notes", rows)] : [];
  inside[0]?.setAttribute("data-inside", "");
  if (!first.length && !rows.length) hits.replaceChildren(say(`Nothing on “${q}”.`));
  else hits.replaceChildren(...first, ...inside);
  hits.scrollTop = top;
  select(first.length ? kept : 0, false);
  const n = named.length + rows.length;
  told.textContent = n ? `${n} found` : "Nothing found";
}

const show = () => {
  warm();
  if (!dialog.open) dialog.showModal();
  input.focus();
  input.select();
  void run();
};

input.addEventListener("input", run);
dialog.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  if (e.key === "ArrowDown") select(at + 1);
  else if (e.key === "ArrowUp") select(at - 1);
  else if (e.key === "Enter" && e.target === input) {
    const a = items()[at];
    if (a && (e.metaKey || e.ctrlKey)) window.open(a.href, "_blank", "noopener");
    else a?.click();
  } else return;
  e.preventDefault();
});
hits.addEventListener("pointermove", (e) => {
  const a = (e.target as Element).closest("a");
  if (a && e.pointerType === "mouse" && a.getAttribute("aria-selected") !== "true") select(items().indexOf(a), false);
});
dialog.addEventListener("click", (e) => {
  const on = e.target as Element;
  if (on === dialog || on.closest("button") || (on.closest("a") && !e.metaKey && !e.ctrlKey)) dialog.close();
});
for (const b of document.querySelectorAll("[data-search]")) b.addEventListener("pointerenter", warm, { once: true });
document.addEventListener("click", (e) => {
  if ((e.target as Element).closest("[data-search]")) show();
});
document.addEventListener("keydown", (e) => {
  const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
  if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
    e.preventDefault();
    show();
  }
});
