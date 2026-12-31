// The writing conventions on top of plain Markdown: [[links]], checked links,
// callouts, Mermaid fences, and component tags found by name.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { CONTENT, ROOT, corpus, fileUrl, headingId, resolve } from "./corpus.ts";
import { notebook } from "./notebook.ts";

type Node = {
  type: string;
  value?: string;
  url?: string;
  lang?: string | null;
  name?: string | null;
  depth?: number;
  children?: Node[];
  attributes?: { type: string; name: string; value: unknown }[];
  data?: Record<string, unknown>;
  meta?: string | null;
  spread?: boolean | null;
  position?: { start: { line: number; offset?: number }; end: { line: number; offset?: number } };
};
type VFile = { path?: string; history?: string[]; value: unknown };

const SRC = path.join(ROOT, "src");
/** Mistakes found in the notes. The build lists them all, then stops (integration.ts). */
export const problems: string[] = [];

function mistake(file: string, node: Node | undefined, why: string): void {
  // A .md file arrives here without its frontmatter, a .mdx file with it.
  const skipped = file.endsWith(".md") ? (corpus().notes.find((n) => n.file === file)?.line ?? 1) - 1 : 0;
  const line = node?.position && node.position.start.line + skipped;
  const message = `content/${file}${line ? `:${line}` : ""}: ${why}`;
  if (!problems.includes(message)) {
    problems.push(message);
    console.error(message);
  }
}

const walk = (node: Node, visit: (node: Node, parent: Node | null, i: number) => number | void, parent: Node | null = null, i = 0): number | void => {
  const next = visit(node, parent, i);
  if (next !== undefined) return next;
  for (let k = 0; k < (node.children?.length ?? 0); k++) {
    const jump = walk(node.children![k], visit, node, k);
    if (typeof jump === "number") k = jump - 1;
  }
};

const text = (s: string): Node => ({ type: "text", value: s });

const noteFile = (file: VFile): string | null => {
  const full = file.path ?? file.history?.[0];
  if (!full) return null;
  const rel = path.relative(CONTENT, full);
  return rel.startsWith("..") ? null : rel.split(path.sep).join("/");
};

// ---- [[links]] and checked links

const WIKI = /(!?)\[\[([^\[\]|#]*)(#[^\[\]|]*)?(?:\\?\|([^\[\]]*))?\]\]/g;

function link(raw: string, hash: string | undefined, words: string | undefined, file: string, node: Node): Node {
  const heading = hash?.slice(1).split("#").at(-1)?.trim();
  const id = heading ? `#${headingId(heading)}` : "";
  if (!raw) return { type: "link", url: id, children: [text(words ?? heading ?? "")] };
  const to = resolve(raw, file);
  if ("error" in to) {
    mistake(file, node, `the link ${to.error}`);
    return { type: "link", url: `/${raw}`, children: [text(words ?? raw)] };
  }
  return { type: "link", url: to.url + id, children: [text(words ?? to.note?.front.title ?? raw)] };
}

// The start of a link whose words hold code, emphasis or maths, so that Markdown has cut it into several nodes.
const OPEN = /\[\[([^\[\]|#]*)(#[^\[\]|]*)?\\?\|([^\[\]]*)$/;

/** Joins the pieces of such a link. True if there was one at the end of this text. */
function joined(parent: Node, i: number, file: string): boolean {
  const node = parent.children![i];
  const open = OPEN.exec(node.value!);
  if (!open) return false;
  const end = parent.children!.findIndex((n, k) => k > i && n.type === "text" && /[\[\]]/.test(n.value!));
  const close = end > 0 ? /^([^\[\]]*)\]\]/.exec(parent.children![end].value!) : null;
  if (!close) return false;
  const last = parent.children![end];
  const made = link(open[1], open[2], "", file, node);
  made.children = [text(open[3]), ...parent.children!.slice(i + 1, end), text(close[1])].filter((n) => n.type !== "text" || n.value);
  parent.children!.splice(i, end - i + 1, text(node.value!.slice(0, open.index)), made, text(last.value!.slice(close[0].length)));
  return true;
}

/** Roughly how many signs a formula shows: a command counts as one, braces as none. */
const signs = (tex: string): number => tex.replace(/\\[a-zA-Z]+|\\./g, "x").replace(/[{}^_\s]/g, "").length;

export function remarkNotes() {
  return (tree: Node, vfile: VFile) => {
    const file = noteFile(vfile);
    if (!file) return;
    walk(tree, (node, parent, i) => {
      if (node.type === "text" && parent && node.value!.includes("[[")) {
        if (joined(parent, i, file)) return i;
        const out: Node[] = [];
        let last = 0;
        for (const m of node.value!.matchAll(WIKI)) {
          if (m.index > last) out.push(text(node.value!.slice(last, m.index)));
          const [, embed, raw, hash, words] = m;
          if (embed) {
            const to = resolve(raw, file);
            if ("error" in to) mistake(file, node, `the image ${to.error}`);
            else out.push({ type: "image", url: to.url, alt: words ?? "", data: { hProperties: { ...pngSize(to.url), loading: "lazy", decoding: "async" } } } as Node);
          } else out.push(link(raw, hash, words, file, node));
          last = m.index + m[0].length;
        }
        if (!last) return;
        if (last < node.value!.length) out.push(text(node.value!.slice(last)));
        parent.children!.splice(i, 1, ...out);
        return i + out.length;
      }
      // $$…$$ alone on one line is a formula of its own, not one in a sentence.
      if (node.type === "paragraph" && parent && node.children?.length === 1 && node.children[0].type === "inlineMath") {
        const math = node.children[0];
        const at = (math.position as { start: { offset?: number } } | undefined)?.start.offset;
        if (at !== undefined && String(vfile.value).startsWith("$$", at)) {
          const code = { type: "element", tagName: "code", properties: { className: ["language-math", "math-display"] }, children: [text(math.value!)] };
          parent.children![i] = { type: "math", value: math.value, data: { hName: "pre", hChildren: [code] } };
          return i + 1;
        }
      }
      if (["link", "image", "definition"].includes(node.type) && node.url) node.url = checked(node.url, file, node);
      if (node.type === "image") {
        const size = pngSize(node.url!);
        node.data = { ...node.data, hProperties: { ...size, loading: "lazy", decoding: "async" } };
      }
      if (node.type === "code" && node.lang === "mermaid" && parent) {
        parent.children![i] = {
          type: "mermaid",
          data: { hName: "pre", hProperties: { className: ["mermaid"] }, hChildren: [{ type: "text", value: node.value }] },
        };
      }
      // Browsers break a line at a hyphen, which would cut a short name in code in two.
      if (node.type === "inlineCode" && /^[^\s]{1,22}$/.test(node.value!) && node.value!.includes("-")) {
        node.data = { ...node.data, hProperties: { className: ["whole"] } };
      }
      // And between a formula and what is written against it: a bracket, a comma, the "-bit" of an $n$-bit register.
      if (node.type === "inlineMath" && parent && parent.type !== "whole" && signs(node.value!) <= 16) {
        const [before, after] = [parent.children![i - 1], parent.children![i + 1]];
        const left = before?.type === "text" ? /[(["'“‘]+$/.exec(before.value!)?.[0] : undefined;
        const right = after?.type === "text" ? /^(?:[.,;:!?)\]"'”’]+|\S{1,16})/.exec(after.value!)?.[0] : undefined;
        if (left) before.value = before.value!.slice(0, -left.length);
        if (right) after.value = after.value!.slice(right.length);
        if (left || right) {
          parent.children![i] = {
            type: "whole",
            data: { hName: "span", hProperties: { className: ["whole"] } },
            children: [...(left ? [text(left)] : []), node, ...(right ? [text(right)] : [])],
          };
          return i + 1;
        }
      }
      if (node.type === "blockquote") callout(node, String(vfile.value));
      if (node.type === "table" && parent && parent.type !== "tableBox") {
        parent.children![i] = { type: "tableBox", data: { hName: "div", hProperties: { className: ["table"] } }, children: [node] };
        return i;
      }
      // A link to a notebook on a line of its own shows the notebook, folded.
      const only = node.type === "paragraph" && node.children?.length === 1 ? node.children[0] : undefined;
      if (parent && only?.type === "link" && /^[^:]*\.ipynb$/.test(only.url ?? "")) {
        const to = resolve(only.url!, file);
        if ("url" in to) {
          parent.children![i] = notebook(to.url, only.children!) as Node;
          return i + 1;
        }
      }
    });
    walk(tree, (node) => {
      const raw = node.type === "text" && /\[\[[\w-]+\/[^\s\]]*/.exec(node.value!)?.[0];
      if (raw) mistake(file, node, `${raw} would show as it is written: the link isn't closed, or its address is cut up`);
    });
    spans(tree, file, String(vfile.value));
  };
}

// ---- Where each block stands in the source, for editing on the page (src/edit/)

const SPANNED = new Set(["paragraph", "heading", "tableCell", "code", "mermaid"]);

/** Gives every block of text data-md="start+length", counted in signs from the start of its file. */
function spans(tree: Node, file: string, value: string): void {
  const note = corpus().notes.find((n) => n.file === file);
  if (!note) return;
  // A .md file arrives here without its frontmatter, a .mdx file with it.
  const skipped = value === note.body ? note.start : value.length === note.start + note.body.length ? 0 : -1;
  if (skipped < 0) return;
  const mark = (node: Node, at: Node["position"]) => {
    const [from, to] = [at?.start.offset, at?.end.offset];
    if (from === undefined || to === undefined) return;
    const span = `${from + skipped}+${to - from}`;
    // The highlighter keeps nothing of a fence but its words after the language (code.ts).
    if (node.type === "code") node.meta = [node.meta, `span=${span}`].filter(Boolean).join(" ");
    else node.data = { ...node.data, hProperties: { ...(node.data?.hProperties as object), "data-md": span } };
  };
  const tight = new Set<Node>();
  walk(tree, (node, parent) => {
    // The page has no <p> in an item of a tight list, so the item stands for its words.
    if (node.type === "list" && !node.spread && !node.children!.some((item) => item.spread)) {
      for (const item of node.children!) {
        tight.add(item);
        if (item.children?.[0]?.type === "paragraph") mark(item, item.children[0].position);
      }
    }
    if (SPANNED.has(node.type) && !(parent && tight.has(parent) && node.type === "paragraph")) mark(node, node.position);
  });
}

/** Width and height of one of the site's own PNGs, so the text below doesn't jump when it arrives. */
function pngSize(url: string): { width: number; height: number } | undefined {
  const rel = url.endsWith(".png") ? corpus().files.find((f) => fileUrl(f) === url) : undefined;
  if (!rel) return;
  const head = readFileSync(path.join(CONTENT, rel)).subarray(0, 24);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

function checked(url: string, file: string, node: Node): string {
  if (/^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(url)) return url;
  if (url.startsWith("/_") || url.startsWith("/@")) return url;
  const [, target, rest = ""] = /^([^?#]*)(.*)$/s.exec(url)!;
  const to = resolve(target, file);
  if ("error" in to) {
    mistake(file, node, `the link ${to.error}`);
    return url;
  }
  return to.url + rest;
}

// ---- > [!note]- Title

const NAMES: Record<string, string> = { tldr: "abstract", summary: "abstract", hint: "tip", important: "tip", caution: "warning", attention: "warning", cite: "quote", faq: "question", help: "question" };

function callout(node: Node, source: string): void {
  const first = node.children?.[0];
  const head = first?.type === "paragraph" ? first.children?.[0] : undefined;
  const m = head?.type === "text" ? /^\[!([a-zA-Z]+)\]([+-]?)[ \t]*/.exec(head.value!) : null;
  if (!m || !first?.children) return;
  const kind = NAMES[m[1].toLowerCase()] ?? m[1].toLowerCase();
  head!.value = head!.value!.slice(m[0].length);
  const start = first.position?.start.offset ?? 0;
  const titleLength = (source.indexOf("\n", start) + 1 || source.length) - start;
  // The title is the rest of the first line; what follows the line break is body.
  const title: Node[] = [];
  const body: Node[] = [];
  let inBody = false;
  for (const child of first.children) {
    if (inBody) body.push(child);
    else if (child.type === "text" && child.value!.includes("\n")) {
      const at = child.value!.indexOf("\n");
      title.push(text(child.value!.slice(0, at)));
      body.push(text(child.value!.slice(at + 1)));
      inBody = true;
    } else if (child.type === "break") inBody = true;
    else title.push(child);
  }
  const named = title.some((t) => t.type !== "text" || t.value!.trim());
  // Both halves know where they stand in the source: the title ends with its line.
  const at = first.position;
  const cut = { line: 0, offset: at?.start.offset === undefined ? undefined : at.start.offset + titleLength };
  const rest = [...(body.some((b) => b.type !== "text" || b.value!.trim()) ? [{ type: "paragraph", children: body, position: at && { start: cut, end: at.end } }] : []), ...node.children!.slice(1)];
  const words = named ? title : [text(kind[0].toUpperCase() + kind.slice(1))];
  const fold = m[2] !== "";
  node.data = {
    hName: fold ? "details" : "aside",
    hProperties: { className: ["callout", kind], ...(m[2] === "+" ? { open: true } : {}) },
  };
  node.children = [{ type: "paragraph", position: named && at ? { start: at.start, end: inBody ? cut : at.end } : undefined, data: { hName: fold ? "summary" : "p", hProperties: { className: ["callout-title"] } }, children: words }, ...rest];
}

// ---- Component tags, found by name

function astroFiles(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (d: string) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) visit(full);
      else if (e.name.endsWith(".astro")) {
        const name = e.name.slice(0, -6);
        if (out.has(name)) throw new Error(`${path.relative(ROOT, full)} and ${path.relative(ROOT, out.get(name)!)} are both called ${name}`);
        out.set(name, full);
      }
    }
  };
  visit(dir);
  return out;
}

const own = (file: string): Map<string, string> => {
  const dir = path.join(SRC, "figures", file.replace(/\.mdx?$/, ""));
  return astroFiles(dir);
};

/** Imports each component a note uses: its own figures, then the shared parts. */
export function remarkComponents() {
  return (tree: Node, vfile: VFile) => {
    const file = noteFile(vfile);
    if (!file?.endsWith(".mdx")) return;
    const wanted = new Map<string, Node>();
    walk(tree, (node) => {
      if ((node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") && /^[A-Z]/.test(node.name ?? "")) {
        if (!wanted.has(node.name!)) wanted.set(node.name!, node);
      }
      if (node.type === "mdxjsEsm") mistake(file, node, "notes have no imports or exports; components are found by name (see AGENTS.md)");
    });
    if (!wanted.size) return;
    const mine = own(file);
    const shared = astroFiles(path.join(SRC, "components"));
    for (const [name, node] of wanted) {
      const from = mine.get(name) ?? shared.get(name);
      if (!from) {
        mistake(file, node, `<${name}> is neither in src/figures/${file.replace(/\.mdx$/, "")}/ nor a shared part`);
        continue;
      }
      tree.children!.unshift(importNode(name, from));
    }
  };
}

const importNode = (name: string, from: string): Node => ({
  type: "mdxjsEsm",
  value: "",
  data: {
    estree: {
      type: "Program",
      sourceType: "module",
      comments: [],
      body: [
        {
          type: "ImportDeclaration",
          specifiers: [{ type: "ImportDefaultSpecifier", local: { type: "Identifier", name } }],
          source: { type: "Literal", value: from, raw: JSON.stringify(from) },
          attributes: [],
        },
      ],
    },
  },
});
