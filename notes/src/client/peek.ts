// Resting the pointer on a link to another note shows how that note, or the
// section linked to, begins. First principles are linked, not repeated, so
// this is how a reader checks one without leaving.
const pages = new Map<string, Promise<Document | null>>();
const read = (path: string): Promise<Document | null> => {
  if (!pages.has(path)) {
    pages.set(path, fetch(path).then(async (r) => (r.ok && r.headers.get("content-type")?.includes("html") ? new DOMParser().parseFromString(await r.text(), "text/html") : null)).catch(() => null));
  }
  return pages.get(path)!;
};

const SKIP = ".facts, .anchor, .figure, .mermaid, .side, .side-mark, .trail, .onward, .about, .table, script, style, details, figure, .code > button";

function opening(doc: Document, id: string): Node[] | null {
  const article = doc.querySelector("article");
  if (!article) return null;
  article.querySelectorAll(SKIP).forEach((el) => el.remove());
  const start = id ? article.querySelector(`#${CSS.escape(id)}`) : article.querySelector("h1");
  if (!start) return null;
  const out: Node[] = [document.importNode(start, true)];
  let length = 0;
  for (let el = start.nextElementSibling; el && length < 700; el = el.nextElementSibling) {
    if (/^H[12]$/.test(el.tagName) || (id && /^H[1-6]$/.test(el.tagName))) break;
    // A custom element would come alive here.
    if (el.localName.includes("-") || !el.textContent?.trim()) continue;
    out.push(document.importNode(el, true));
    length += el.textContent.length;
  }
  for (const n of out) {
    if (!(n instanceof Element)) continue;
    n.removeAttribute("id");
    n.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    n.querySelectorAll(".try").forEach((el) => el.replaceWith(...el.childNodes));
  }
  return length ? out : null;
}

if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
  let box: HTMLElement | null = null;
  let timer = 0;
  let over: HTMLAnchorElement | null = null;
  const close = () => {
    clearTimeout(timer);
    box?.remove();
    box = over = null;
  };
  const show = async (a: HTMLAnchorElement) => {
    const url = new URL(a.href);
    const doc = await read(url.pathname);
    const body = doc && opening(doc.cloneNode(true) as Document, decodeURIComponent(url.hash.slice(1)));
    if (!body || over !== a) return;
    box = document.createElement("div");
    box.className = "peek";
    box.setAttribute("aria-hidden", "true");
    box.append(...body);
    document.body.append(box);
    // By the line the pointer is on, when the link breaks across two.
    const r = [...a.getClientRects()].find((l) => l.bottom > pointer.y - 2) ?? a.getBoundingClientRect();
    const below = innerHeight - r.bottom > box.offsetHeight + 16 || r.top < box.offsetHeight + 16;
    box.style.left = `${Math.max(16, Math.min(r.left, innerWidth - box.offsetWidth - 16)) + scrollX}px`;
    box.style.top = `${(below ? r.bottom + 8 : r.top - box.offsetHeight - 8) + scrollY}px`;
  };
  const pointer = { y: 0 };
  document.addEventListener("pointerover", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>("article a[href]:not(svg a)");
    if (a === over && a) return;
    if (box?.contains(e.target as Node)) return;
    close();
    if (!a || a.closest(".entries, .trail, .turn, .near, .about, .tag-index, .home-map, .home-latest, .anchor") || a.origin !== location.origin) return;
    if (a.pathname === location.pathname || /^\/(tags|graph|docs)\b|\.\w+$/.test(a.pathname)) return;
    over = a;
    pointer.y = e.clientY;
    void read(a.pathname);
    timer = window.setTimeout(() => show(a), 260);
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && close());
  document.addEventListener("click", close);
}
