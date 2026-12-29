// Search: a dialog over a Pagefind index that loads when it is first opened.
type Sub = { title: string; url: string; excerpt: string };
type Hit = { url: string; excerpt: string; meta: { title: string }; sub_results: Sub[] };
type Pagefind = { init(): Promise<void>; debouncedSearch(q: string, o?: object, ms?: number): Promise<{ results: { data(): Promise<Hit> }[] } | null> };

let engine: Promise<Pagefind> | undefined;
const load = (): Promise<Pagefind> =>
  (engine ??= import(/* @vite-ignore */ `${location.origin}/pagefind/pagefind.js`).then(async (m: Pagefind) => {
    await m.init();
    return m;
  }));

const dialog = document.createElement("dialog");
dialog.className = "search";
dialog.setAttribute("aria-label", "Search the notes");
dialog.innerHTML = `<input type="search" placeholder="Search the notes" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="search-hits" aria-label="Search the notes"><ol id="search-hits" role="listbox"></ol>`;
document.body.append(dialog);
const input = dialog.querySelector("input")!;
const list = dialog.querySelector("ol")!;
let at = 0;

const clean = (url: string): string => url.replace(/index\.html$/, "").replace(/\.html(?=#|$)/, "");
const where = (url: string): string => clean(url).split("#")[0].split("/").slice(1, -1).map((s) => s.replace(/^\d+-/, "").replace(/-/g, " ")).join(" / ");

function select(i: number): void {
  const items = [...list.children];
  if (!items.length) return;
  at = (i + items.length) % items.length;
  items.forEach((el, k) => el.setAttribute("aria-selected", String(k === at)));
  items[at].scrollIntoView({ block: "nearest" });
}

function say(words: string): void {
  const p = document.createElement("li");
  p.className = "none";
  p.textContent = words;
  list.replaceChildren(p);
}

async function run(): Promise<void> {
  const q = input.value.trim();
  if (!q) return list.replaceChildren();
  let found;
  try {
    found = await (await load()).debouncedSearch(q, {}, 120);
  } catch {
    return say("Search runs on the built site, not in the development server.");
  }
  if (!found || input.value.trim() !== q) return;
  const hits = await Promise.all(found.results.slice(0, 12).map((r) => r.data()));
  if (input.value.trim() !== q) return;
  if (!hits.length) return say(`Nothing on “${q}”.`);
  list.replaceChildren(
    ...hits.map((hit) => {
      // Go straight to the section that matches best.
      const sub = hit.sub_results.find((s) => s.url.includes("#") && s.excerpt === hit.excerpt);
      const li = document.createElement("li");
      li.role = "option";
      const a = document.createElement("a");
      a.href = clean(sub?.url ?? hit.url);
      const title = document.createElement("b");
      title.textContent = hit.meta.title;
      const place = document.createElement("span");
      place.className = "where";
      place.textContent = where(hit.url);
      const words = document.createElement("p");
      words.innerHTML = hit.excerpt;
      a.append(title, place, words);
      li.append(a);
      return li;
    }),
  );
  select(0);
}

const show = () => {
  void load().catch(() => {});
  if (!dialog.open) dialog.showModal();
  input.select();
};

input.addEventListener("input", run);
dialog.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") select(at + 1);
  else if (e.key === "ArrowUp") select(at - 1);
  else if (e.key === "Enter") list.children[at]?.querySelector("a")?.click();
  else return;
  e.preventDefault();
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog || (e.target as Element).closest("a")) dialog.close();
});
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
