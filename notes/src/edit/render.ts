// Shows Markdown written on the page the way the site would. It knows what the
// notes use most; whatever else it meets is shown as it was written.
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import katex from "katex";

type Node = { type: string; value?: string; url?: string; lang?: string | null; depth?: number; ordered?: boolean; start?: number | null; spread?: boolean | null; checked?: boolean | null; alt?: string; align?: (string | null)[]; children?: Node[] };

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);
const el = (tag: string, name = "", ...kids: (globalThis.Node | string)[]): HTMLElement => {
  const e = document.createElement(tag);
  if (name) e.className = name;
  e.append(...kids);
  return e;
};
const safe = (url: string): string => (/^(https?:|mailto:|\/|#|\.)/.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : "#");

function maths(tex: string, displayMode: boolean): HTMLElement {
  const box = document.createElement("span");
  katex.render(tex, box, { displayMode, throwOnError: false, strict: false });
  return (box.firstElementChild as HTMLElement) ?? box;
}

const WIKI = /(!?)\[\[([^[\]|#]*)(#[^[\]|]*)?(?:\\?\|([^[\]]*))?\]\]/g;
function text(value: string): (globalThis.Node | string)[] {
  const out: (globalThis.Node | string)[] = [];
  let last = 0;
  for (const m of value.matchAll(WIKI)) {
    out.push(value.slice(last, m.index));
    const a = el("a", "", m[4] ?? (m[2] || m[3]?.slice(1) || "")) as HTMLAnchorElement;
    a.setAttribute("href", m[2] ? `/${m[2].toLowerCase().replace(/^\//, "").replace(/\s/g, "-")}` : (m[3] ?? "#").toLowerCase().replace(/\s/g, "-"));
    out.push(a);
    last = m.index + m[0].length;
  }
  out.push(value.slice(last));
  return out.filter((p) => p !== "");
}

const OPEN = /^<([A-Za-z]\w*)((?:\s[^>]*)?)>$/;
const attr = (s: string, name: string): string => new RegExp(`\\s${name}="([^"]*)"`).exec(s)?.[1] ?? "";
/** The shared parts a sentence can hold (src/components/), and plain tags. */
function shell(tag: string, rest: string): HTMLElement | null {
  if (tag === "Side") return el("small", "side");
  if (tag === "Key") {
    const e = el("span", "key");
    e.style.setProperty("--key", `var(--c-${attr(rest, "c")})`);
    return e;
  }
  if (tag === "Try") return el("span", "try");
  if (/^(span|sup|sub|b|i|em|strong|code|kbd|small|u|s|mark)$/.test(tag)) return el(tag, attr(rest, "class"));
  return null;
}

/** Sentences: tags stand between their words as separate nodes, so what lies between two is put inside. */
function inline(nodes: Node[]): globalThis.Node[] {
  const root = document.createDocumentFragment();
  const stack: { tag: string; to: ParentNode & globalThis.Node }[] = [{ tag: "", to: root }];
  const here = () => stack.at(-1)!.to;
  for (const n of nodes) {
    if (n.type === "html") {
      const open = OPEN.exec(n.value!);
      const close = /^<\/([A-Za-z]\w*)>$/.exec(n.value!);
      const box = open && !n.value!.endsWith("/>") ? shell(open[1], open[2]) : null;
      if (box) {
        if (open![1] === "Side") here().append(el("span", "side-mark"));
        here().append(box);
        stack.push({ tag: open![1], to: box });
      } else if (close && stack.at(-1)!.tag === close[1]) stack.pop();
      else if (/^<br\s*\/?>$/.test(n.value!)) here().append(el("br"));
      else if (!/^<wbr/.test(n.value!)) here().append(el("code", "", n.value!));
    } else here().append(...leaf(n));
  }
  return [...root.childNodes];
}

function leaf(n: Node): (globalThis.Node | string)[] {
  const kids = () => inline(n.children ?? []);
  switch (n.type) {
    case "text": return text(n.value!);
    case "strong": return [el("strong", "", ...kids())];
    case "emphasis": return [el("em", "", ...kids())];
    case "delete": return [el("del", "", ...kids())];
    case "inlineCode": return [el("code", "", n.value!)];
    case "inlineMath": return [maths(n.value!, false)];
    case "break": return [el("br")];
    case "link": {
      const a = el("a", "", ...kids());
      a.setAttribute("href", safe(n.url!));
      return [a];
    }
    case "image": {
      const img = el("img") as HTMLImageElement;
      img.src = safe(n.url!);
      img.alt = n.alt ?? "";
      return [img];
    }
    default: return n.children ? kids() : [n.value ?? ""];
  }
}

/** The reader's links are cut into pieces by the parser when their words hold code or maths; joined back here. */
function join(n: Node): Node {
  const kids = n.children;
  if (!kids) return n;
  for (let i = 0; i < kids.length; i++) {
    const open = kids[i].type === "text" && /\[\[([^[\]|#]*)(#[^[\]|]*)?\\?\|([^[\]]*)$/.exec(kids[i].value!);
    if (!open) continue;
    const end = kids.findIndex((k, j) => j > i && k.type === "text" && /^[^[\]]*\]\]/.test(k.value!));
    if (end < 0) continue;
    const close = /^([^[\]]*)\]\]/.exec(kids[end].value!)!;
    const link: Node = { type: "link", url: `/${open[1].toLowerCase()}${open[2] ?? ""}`, children: [{ type: "text", value: open[3] }, ...kids.slice(i + 1, end), { type: "text", value: close[1] }] };
    kids.splice(i, end - i + 1, { type: "text", value: kids[i].value!.slice(0, open.index) }, link, { type: "text", value: kids[end].value!.slice(close[0].length) });
  }
  kids.forEach(join);
  return n;
}

function block(n: Node, tight = false): globalThis.Node[] {
  const kids = () => (n.children ?? []).flatMap((c) => block(c));
  switch (n.type) {
    case "paragraph": {
      const only = n.children!.length === 1 && n.children![0].type === "inlineMath" ? n.children![0] : null;
      if (only?.value !== undefined && (n as { raw?: string }).raw?.startsWith("$$")) return [maths(only.value!, true)];
      return tight ? inline(n.children!) : [el("p", "", ...inline(n.children!))];
    }
    case "heading": return [el(`h${Math.max(2, n.depth!)}`, "", ...inline(n.children!))];
    case "math": return [maths(n.value!, true)];
    case "thematicBreak": return [el("hr")];
    case "code": {
      const pre = el("pre", "astro-code", el("code", "", ...n.value!.split("\n").flatMap((l, i) => [...(i ? ["\n"] : []), el("span", "line", l)])));
      return [pre];
    }
    case "list": {
      const loose = n.spread || n.children!.some((c) => c.spread);
      const list = el(n.ordered ? "ol" : "ul", "", ...n.children!.map((c) => el("li", "", ...c.children!.flatMap((k) => block(k, !loose)))));
      if (n.ordered && n.start && n.start !== 1) list.setAttribute("start", String(n.start));
      return [list];
    }
    case "blockquote": {
      const first = n.children?.[0]?.children?.[0];
      const m = first?.type === "text" ? /^\[!([a-zA-Z]+)\][+-]?[ \t]*([^\n]*)\n?/.exec(first.value!) : null;
      if (!m) return [el("blockquote", "", ...kids())];
      first!.value = first!.value!.slice(m[0].length);
      const kind = m[1].toLowerCase();
      return [el("aside", `callout ${kind}`, el("p", "callout-title", m[2] || kind[0].toUpperCase() + kind.slice(1)), ...kids().filter((k) => k.textContent))];
    }
    case "table": {
      const [head, ...rows] = n.children!;
      const row = (r: Node, tag: string) => el("tr", "", ...r.children!.map((c, i) => {
        const cell = el(tag, "", ...inline(c.children!));
        if (n.align?.[i]) cell.setAttribute("align", n.align[i]!);
        return cell;
      }));
      return [el("div", "table", el("table", "", el("thead", "", row(head, "th")), el("tbody", "", ...rows.map((r) => row(r, "td")))))];
    }
    case "html": return [el("pre", "astro-code ed-raw", el("code", "", el("span", "line", n.value!)))];
    default: return n.children ? kids() : [el("p", "", n.value ?? "")];
  }
}

export function render(markdown: string): globalThis.Node[] {
  const tree = parser.parse(markdown) as unknown as Node & { children: (Node & { position: { start: { offset: number } } })[] };
  // $$…$$ on one line is a formula of its own.
  for (const n of tree.children) if (n.type === "paragraph") (n as { raw?: string }).raw = markdown.slice(n.position.start.offset, n.position.start.offset + 2);
  join(tree);
  return tree.children.flatMap((n) => block(n));
}

/** The words of one block, without the element it is in: null when the Markdown now makes several blocks, or another kind. */
export function renderInto(markdown: string, tag: string): globalThis.Node[] | null {
  const cell = tag === "td" || tag === "th";
  const nodes = render(cell ? markdown.replace(/^\s*\|\s*|\s*\|?\s*$/g, "").replace(/\\\|/g, "|") : markdown);
  if (!nodes.length) return [];
  if (nodes.length !== 1) return null;
  const got = (nodes[0] as Element).localName;
  return got === tag || (["td", "th", "li", "summary"].includes(tag) && got === "p") ? [...nodes[0].childNodes] : null;
}
