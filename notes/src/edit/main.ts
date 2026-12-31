// Editing a note on its own page. Loaded only in a browser where it was turned
// on at /edit/. Words are typed in place, everything else is changed as
// Markdown, and all of it stays in this browser until it is copied or saved.
import css from "./style.css?inline";
import { align, isAtom, rewrite, seen } from "./align.ts";
import { collect, find, plain, tie, wordsOf, type Block } from "./blocks.ts";
import { place, type Item, type Page, type Placed } from "./changes.ts";
import { nameOf } from "./export.ts";
import { mark } from "./mark.ts";
import { doneWords, openPanel, source as fetchSource, type Hooks } from "./panel.ts";
import { depth, read } from "./read.ts";
import { isOurs, load, mode, pages, save, setMode } from "./store.ts";
import { button, grow, icon, node, say } from "./ui.ts";

const root = document.documentElement;
const article = document.querySelector<HTMLElement>("article");
const touch = matchMedia("(hover: none)");
const path = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "/");

const style = document.createElement("style");
style.textContent = css;
document.head.append(style);

let page: Page | null = null;
let text = "";
let blocks: Block[] = [];
let byEl = new Map<Element, Block>();
let active: Block | null = null;
/** Elements the changes have put on the page, by the change. */
let shown = new Map<string, HTMLElement>();

const ICON = {
  pen: "M10.7 2.8l2.5 2.5L5.6 12.9l-3.1.6.6-3.1zM9.2 4.3l2.5 2.5",
  note: "M2.5 3h11v7.5H8L5 13.2v-2.7H2.5z",
  add: "M8 3v10M3 8h10",
  code: "M5.2 4.5L2 8l3.2 3.5M10.8 4.5L14 8l-3.2 3.5",
  bin: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5",
  undo: "M5.5 3L2.5 6l3 3M2.5 6h7a3.5 3.5 0 010 7H6",
};

// ---- The pencil in the bar at the top

const pen = button("Edit this page (E)", () => (mode() === "on" ? leave() : void enter()), icon(ICON.pen));
pen.className = "ed ed-pen";
pen.setAttribute("aria-label", "Edit this page");
document.querySelector("body > .top .theme")?.before(pen);
const count = (): number => pages().reduce((n, p) => n + p.items.length, 0);

const bar = node("div", "ed ed-bar");
const tally = button("", () => openPanel(hooks));
tally.className = "ed-tally";
const hint = node("span", "ed-hint");
const done = button("Done", () => leave());
done.className = "ed-main";
bar.append(hint, tally, done);
bar.setAttribute("role", "toolbar");
bar.setAttribute("aria-label", "Editing");

function tell(): void {
  const n = count();
  pen.toggleAttribute("data-some", n > 0);
  pen.setAttribute("aria-pressed", String(mode() === "on"));
  tally.hidden = !n;
  tally.textContent = `Export ${n} change${n === 1 ? "" : "s"}`;
  hint.hidden = n > 0;
  hint.textContent = !page ? "Nothing to edit on this page" : touch.matches ? "Tap any text to edit it" : "Click any text to edit it";
}

// ---- Keeping changes

let full = false;
function keep(): void {
  if (!page) return;
  if (!save(page) && !full) {
    full = true;
    say("This browser has no room left to keep changes. Export what you have.");
  }
  tell();
}
const id = (): string => Math.random().toString(36).slice(2, 10);
const own = (b: Block, kind: Item["kind"]): Item | undefined => page?.items.find((i) => i.kind === kind && i.start === b.start && i.tag === b.tag);
function item(b: Block, kind: Item["kind"], more: Partial<Item>, after?: Item): Item {
  const made: Item = { id: id(), kind, start: b.start, length: b.length, old: b.old, before: b.before, tag: b.tag, ...(b.section ? { section: b.section } : {}), ...(b.about ? { about: true } : {}), made: Date.now(), ...more };
  if (after) page!.items.splice(page!.items.indexOf(after) + 1, 0, made);
  else page!.items.push(made);
  return made;
}
function forget(i: Item): void {
  if (page) page.items = page.items.filter((o) => o !== i && o.id !== i.id);
}

// ---- A block on the page

const isMdx = (): boolean => page!.file.endsWith(".mdx");
/** What the lines of a block start with after its first: the marks of its quote, the indent of its item. */
const leadOf = (b: Block): string => {
  const line = text.slice(text.lastIndexOf("\n", b.start - 1) + 1, b.start);
  return b.tag === "li" ? /^[ \t]*(?:>[ \t]?)*/.exec(line)![0] : /^[\s>*+\-\d.)]*$/.test(line) ? line.replace(/[^>\s]/g, " ") : "";
};
const outer = (b: Block): HTMLElement => b.box ?? (b.el.closest<HTMLElement>(".code") ?? b.el);

function open(b: Block): void {
  if (!tie(b)) return;
  b.el.contentEditable = "plaintext-only";
  // A browser that doesn't know the word leaves the block closed.
  if (b.el.contentEditable !== "plaintext-only") b.el.contentEditable = "true";
  b.el.spellcheck = true;
  for (const u of b.tied!.units) if (u.atom) (u.atom as HTMLElement).contentEditable = "false";
  b.el.querySelectorAll<HTMLElement>(".anchor, .side-mark").forEach((a) => (a.contentEditable = "false"));
}
function shut(b: Block): void {
  for (const e of [b.el, ...b.el.querySelectorAll("[contenteditable]")]) e.removeAttribute("contenteditable");
  b.el.removeAttribute("spellcheck");
}
/** Remembers the block as the site made it, before its first change. */
const remember = (b: Block): void => void (b.first ??= [...b.el.childNodes].map((n) => n.cloneNode(true)));

function restore(b: Block): void {
  b.box?.remove();
  b.box = undefined;
  outer(b).hidden = false;
  b.el.hidden = false;
  if (b.first) b.el.replaceChildren(...b.first);
  b.first = undefined;
  b.base = b.old;
  b.el.classList.remove("ed-changed", "ed-gone", "ed-typed");
}

/** Puts new Markdown for a block on the page. */
async function show(b: Block, markdown: string): Promise<void> {
  const { render, renderInto } = await import("./render.ts");
  remember(b);
  b.box?.remove();
  b.box = undefined;
  outer(b).hidden = false;
  if (b.tag === "h1") b.el.textContent = titleOf(markdown);
  else {
    const typed = b.tied || !["pre", "mermaid", "figure", "math", "summary", "image"].includes(b.tag);
    const kids = typed ? renderInto(markdown, b.tag) : null;
    if (kids) b.el.replaceChildren(...kids);
    else {
      const box = node("div", "ed ed-out", ...render(markdown));
      if (!box.childNodes.length) box.append(node("p", "ed-none", "Empty"));
      const whole = b.el.closest<HTMLElement>(".code") ?? b.el;
      whole.after(box);
      whole.hidden = true;
      b.box = box;
      byEl.set(box, b);
    }
  }
  b.base = markdown;
  (b.box ?? b.el).classList.add("ed-changed");
  if (!b.box) open(b);
}
const titleOf = (line: string): string => {
  const v = line.replace(/^title:\s*/, "").trim();
  return /^".*"$/.test(v) ? v.slice(1, -1).replace(/\\(["\\])/g, "$1") : /^'.*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : v;
};

/** Takes what was typed in a block back to its source. */
function commit(b: Block): void {
  if (!page || !b.tied) return;
  const now = seen(read(b.el, new Set(b.tied.units.flatMap((u) => (u.atom ? [u.atom] : [])))), b.tied.units);
  let made: string, rough: string | undefined;
  if (b.tag === "h1") {
    const words = now.map((s) => s.ch).join("").trim();
    // YAML reads a colon or a hash in bare words as its own.
    made = /^["']|: | #|^[-?[\]{},&*!|>%@`]|[:\s]$/.test(words) || /^title:\s*["']/.test(b.old) ? `title: ${JSON.stringify(words)}` : `title: ${words}`;
  } else {
    made = rewrite(b.base, b.tied, now, { depth: depth(b.el), code: (e) => !!e.closest("code"), lead: leadOf(b), mdx: isMdx(), cell: b.tag === "td" || b.tag === "th" });
    // Read back: the new source has to say what the page says.
    const letters = (list: { ch: string; atom?: unknown }[]) => list.map((u) => (u.atom || isAtom(u.ch) ? "\u25a1" : u.ch)).join("").replace(/[\s\\`]+/g, "");
    const back = align(made, read(b.el));
    if (made.trim() && (!back || letters(back.units) !== letters(now)) && !typedMarks(b)) rough = plain(b.el);
  }
  const had = own(b, "edit");
  if (made === b.old || (made.trim() === b.old.trim() && rough === undefined)) {
    if (had) forget(had);
    b.el.classList.remove("ed-changed");
  } else {
    if (had) Object.assign(had, { new: made, rough });
    else item(b, "edit", { new: made, ...(rough !== undefined ? { rough } : {}) });
    b.el.classList.add("ed-changed");
  }
  keep();
  tools.sync();
}
/** Whether marks of Markdown stand in the block as they were typed. */
const typedMarks = (b: Block): boolean => /\*\S|\S\*|`|\$[^$]+\$|\]\(|\[\[|\n|(?:^|\s)_\S/.test(b.el.innerText ?? b.el.textContent ?? "");

let later = 0;
let dirty: Block | null = null;
function flush(): void {
  clearTimeout(later);
  const b = dirty;
  dirty = null;
  if (b) commit(b);
}
/** When the reader leaves a block, Markdown typed in it turns into what it means. */
async function finish(b: Block): Promise<void> {
  if (dirty === b) flush();
  const i = own(b, "edit");
  if (!i?.new || i.rough !== undefined || b.box || !b.tied || b.tag === "h1") return;
  if (typedMarks(b) || i.new.includes("\n\n")) await show(b, i.new);
}

// ---- The tools of one block

const tools = (() => {
  const el = node("div", "ed ed-tools");
  el.setAttribute("role", "toolbar");
  el.setAttribute("aria-label", "This block");
  const make = (name: string, words: string, path: string, act: (b: Block) => void) => {
    const b = button(words, () => active && act(active), icon(path));
    b.append(node("span", "", name));
    b.dataset.tool = name.toLowerCase();
    el.append(b);
    return b;
  };
  make("Comment", "Comment on this, or on the words selected", ICON.note, (b) => comment(b));
  const add = make("Add", "Add below", ICON.add, (b) => below(b));
  const src = make("Markdown", "Edit as Markdown", ICON.code, (b) => asSource(b));
  const bin = make("Remove", "Remove", ICON.bin, (b) => remove(b));
  const undo = make("Undo", "Back to how it was", ICON.undo, (b) => undoBlock(b));
  const sync = () => {
    const b = active;
    el.toggleAttribute("data-on", !!b);
    if (!b) return;
    undo.hidden = !own(b, "edit") && !own(b, "delete");
    src.hidden = b.about || !!own(b, "delete") || b.tag === "h1";
    bin.hidden = b.about || !!own(b, "delete") || ["h1", "td", "th", "summary"].includes(b.tag);
    add.hidden = ["h1", "td", "th", "summary"].includes(b.tag);
    if (matchMedia("(max-width: 47.99em)").matches) return void el.removeAttribute("style");
    // Above the block, at the right end of the column.
    const r = outer(b).getBoundingClientRect(), a = article!.getBoundingClientRect(), pad = getComputedStyle(article!);
    const right = a.right - parseFloat(pad.paddingRight);
    el.style.top = `${r.top + scrollY - el.offsetHeight - 6}px`;
    el.style.left = `${Math.max(a.left, Math.min(right, Math.max(r.right, r.left + 260)) - el.offsetWidth) + scrollX}px`;
  };
  return { el, sync };
})();

function activate(b: Block | null): void {
  if (active === b) return tools.sync();
  const old = active;
  active = b;
  old && outer(old).classList.remove("ed-active");
  b && outer(b).classList.add("ed-active");
  delete root.dataset.typing;
  if (old) void finish(old).then(() => tools.sync());
  tools.sync();
}

const spot = (b: Block): Element => {
  const whole = outer(b);
  if (b.tag === "td" || b.tag === "th") return whole.closest(".table") ?? whole.closest("table") ?? whole;
  if (b.tag === "summary") return whole.closest("details") ?? whole;
  if (b.tag === "h1") return whole.parentElement!.querySelector(":scope > .facts") ?? whole;
  return whole;
};
/** Puts an element of ours after a block and after what already hangs there. */
function hang(b: Block, el: HTMLElement): void {
  const li = b.tag === "li" ? b.el.closest("li") : null;
  if (li) {
    const inner = [...li.children].find((c) => c.matches("ul, ol"));
    return void (inner ? inner.before(el) : li.append(el));
  }
  let at = spot(b);
  while (at.nextElementSibling?.matches(".ed-note")) at = at.nextElementSibling;
  at.after(el);
}

// ---- Comments

const ranges = new Map<string, Range>();
function paint(): void {
  if (!("highlights" in CSS)) return;
  if (ranges.size) CSS.highlights.set("ed-quote", new Highlight(...ranges.values()));
  else CSS.highlights.delete("ed-quote");
}
function comment(b: Block): void {
  const picked = getSelection();
  const range = picked?.rangeCount && !picked.isCollapsed ? picked.getRangeAt(0) : null;
  const quote = range && (b.box ?? b.el).contains(range.commonAncestorContainer) ? wordsOf(range) : "";
  flush();
  const i = item(b, "comment", { note: "", ...(quote ? { quote } : {}) });
  picked?.removeAllRanges();
  const card = showNote(b, i);
  card.querySelector("textarea")!.focus();
}
function showNote(b: Block, i: Item): HTMLElement {
  const area = node("textarea", "");
  area.value = i.note ?? "";
  area.rows = 1;
  area.placeholder = i.quote ? "What about these words?" : `What about this ${nameOf(b.tag)}?`;
  area.setAttribute("aria-label", "Comment");
  const card = node("div", "ed ed-note", ...(i.quote ? [node("q", "", i.quote.length > 90 ? `${i.quote.slice(0, 88)}…` : i.quote)] : []), area);
  const drop = () => {
    forget(i);
    ranges.delete(i.id);
    shown.delete(i.id);
    paint();
    card.remove();
    keep();
    tools.sync();
  };
  const x = button("Delete comment", () => {
    drop();
    say("Comment deleted.", { words: "Undo", do: () => (page!.items.push(i), showNote(b, i), keep()) });
  }, icon("M4 4l8 8M12 4l-8 8"));
  x.className = "ed-x";
  x.setAttribute("aria-label", "Delete this comment");
  card.append(x);
  area.addEventListener("input", () => {
    i.note = area.value;
    keep();
  });
  area.addEventListener("blur", () => !area.value.trim() && card.isConnected && drop());
  area.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) e.preventDefault(), area.blur();
  });
  hang(b, card);
  grow(area);
  shown.set(i.id, card);
  const r = i.quote ? find(b.box ?? b.el, i.quote) : null;
  if (r) ranges.set(i.id, r);
  paint();
  tools.sync();
  return card;
}

// ---- Adding

const BOX = "article, details:not(.callout), .callout, blockquote";
/** The block, or the list or table it is in, as one of the things its quote, fold or page is made of. */
function standing(el: Element): HTMLElement {
  let e = el as HTMLElement;
  while (e.parentElement && !e.parentElement.matches(BOX)) e = e.parentElement;
  return e;
}
function below(b: Block): void {
  if (b.tag === "li") return add(b, { side: "item" }, b.el.closest("li")!);
  const at = standing(outer(b));
  const quote = at.parentElement!.matches(".callout, blockquote");
  const inFold = at.parentElement!.localName === "details" && !quote;
  add(b, { side: "after", ...(quote ? { lead: leadOf(b) } : inFold || b.about ? {} : { out: true }) }, spot(b));
}
/** From the plus in the margin: always a thing of its own on the page. */
function beside(top: HTMLElement, side: "before" | "after"): void {
  if (top.matches(".ed-new")) {
    const i = page!.items.find((o) => shown.get(o.id) === top)!;
    const b = blocks.find((o) => o.start === i.start && o.tag === i.tag)!;
    return add(b, { side: "after", out: i.out, lead: i.lead }, top, i);
  }
  const inside = blocks.filter((o) => top.contains(o.el) || o.box === top);
  const b = side === "before" ? inside[0] : inside.at(-1);
  if (b) add(b, side === "before" ? { side } : { side, out: true }, top);
}
function add(b: Block, how: Partial<Item>, at: Element, after?: Item): void {
  flush();
  // One that is still empty is used first.
  const empty = page!.items.find((i) => i.kind === "insert" && !i.new?.trim());
  if (empty) forget(empty), shown.get(empty.id)?.remove();
  const i = item(b, "insert", { new: "", ...how }, after);
  activate(null);
  void showNew(b, i, at).then((box) => box.querySelector("textarea")?.focus());
}
async function showNew(b: Block, i: Item, at: Element): Promise<HTMLElement> {
  const list = i.side === "item";
  const box = node(list ? "li" : "div", "ed ed-new");
  if (i.side === "before") at.before(box);
  else at.after(box);
  shown.set(i.id, box);
  const drop = () => {
    forget(i);
    shown.delete(i.id);
    box.remove();
    keep();
  };
  const write = () => {
    if (box.querySelector(":scope > textarea")) return;
    const area = node("textarea", "");
    area.value = i.new ?? "";
    area.rows = 1;
    area.placeholder = list ? "New item" : "Write here, in Markdown";
    area.setAttribute("aria-label", list ? "New list item" : "New text, in Markdown");
    area.addEventListener("input", () => {
      i.new = area.value;
      keep();
    });
    area.addEventListener("keydown", (e) => {
      if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) e.preventDefault(), area.blur();
      else if (list && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (area.value.trim()) add(b, { side: "item" }, box, i);
        else {
          // Enter on an empty item leaves the list.
          const top = standing(box);
          drop();
          beside(top, "after");
        }
      } else if (e.key === "Backspace" && !area.value) e.preventDefault(), area.blur();
    });
    area.addEventListener("blur", () => void read());
    box.replaceChildren(area);
    box.dataset.write = "";
    grow(area);
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  };
  const read = async () => {
    if (!box.isConnected) return;
    if (!i.new?.trim()) return drop();
    const { render } = await import("./render.ts");
    const kids = render(list ? i.new.replace(/^(?:[-*+]|\d+[.)])[ \t]+/, "") : i.new);
    const x = button("Remove", () => {
      drop();
      say("Removed.", { words: "Undo", do: () => (page!.items.push(i), void showNew(b, i, at.isConnected ? at : spot(b)), keep()) });
    }, icon("M4 4l8 8M12 4l-8 8"));
    x.className = "ed-x";
    x.setAttribute("aria-label", "Remove what you added");
    box.replaceChildren(...(list && kids.length === 1 && (kids[0] as Element).localName === "p" ? kids[0].childNodes : kids), x);
    delete box.dataset.write;
  };
  box.addEventListener("click", (e) => {
    if (!(e.target as Element).closest("button, textarea")) write();
  });
  if (i.new?.trim()) await read();
  else write();
  return box;
}

// ---- Editing as Markdown, removing, taking back

function asSource(b: Block): void {
  if (dirty === b) flush();
  if (b.el.querySelector(":scope > .ed-src") || shown.get(`src:${b.start}`)) return;
  const i = own(b, "edit");
  const whole = i?.new ?? b.old;
  const area = node("textarea", "");
  area.value = whole;
  area.rows = 1;
  area.spellcheck = b.tag !== "pre" && b.tag !== "figure";
  area.setAttribute("aria-label", "Markdown of this block");
  const box = node("div", `ed ed-src${["pre", "mermaid", "figure", "math", "td", "th"].includes(b.tag) ? " ed-mono" : ""}`, area);
  const at = outer(b);
  const cell = b.tag === "td" || b.tag === "th" || b.tag === "li";
  const hidden = cell ? null : at;
  if (cell) {
    remember(b);
    shut(b);
    b.el.replaceChildren(box);
  } else {
    at.after(box);
    at.hidden = true;
  }
  shown.set(`src:${b.start}`, box);
  let over = false;
  const end = async (take: boolean) => {
    if (over) return;
    over = true;
    shown.delete(`src:${b.start}`);
    const value = area.value.replace(/\s+$/, "");
    box.remove();
    if (hidden) hidden.hidden = false;
    const was = own(b, "edit");
    const next = take ? value : whole;
    if (next === b.old) {
      if (was) forget(was);
      restore(b);
      open(b);
    } else {
      if (was) Object.assign(was, { new: next, rough: undefined });
      else item(b, "edit", { new: next });
      await show(b, next);
    }
    keep();
    tools.sync();
  };
  area.addEventListener("blur", () => void end(true));
  area.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") e.preventDefault(), void end(false);
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.preventDefault(), area.blur();
  });
  grow(area);
  area.focus();
  area.setSelectionRange(0, 0);
  tools.sync();
}

function remove(b: Block): void {
  flush();
  const had = own(b, "edit");
  if (had) forget(had), restore(b), open(b);
  const i = item(b, "delete", {});
  outer(b).classList.add("ed-gone");
  shut(b);
  keep();
  tools.sync();
  (document.activeElement as HTMLElement | null)?.blur?.();
  say(`Marked for removal.`, { words: "Undo", do: () => (forget(i), outer(b).classList.remove("ed-gone"), open(b), keep(), tools.sync()) });
}
function undoBlock(b: Block): void {
  dirty = null;
  for (const kind of ["edit", "delete"] as const) {
    const i = own(b, kind);
    if (i) forget(i);
  }
  restore(b);
  open(b);
  keep();
  tools.sync();
}

/** A change whose place reads differently on the site by now: both are shown, and the reader chooses. */
function clash(b: Block | undefined, i: Placed): void {
  if (!b) return;
  const card = node("div", "ed ed-note ed-clash", node("b", "", i.kind === "comment" ? "This text has changed since your comment" : "This text has changed on the site since your change"), node("p", "", i.kind === "comment" ? i.note! : i.kind === "delete" ? "You had removed it." : i.new ?? ""));
  const end = () => (card.remove(), shown.delete(i.id), keep());
  const real = page!.items.find((o) => o.id === i.id)!;
  card.append(
    button(i.kind === "comment" ? "Keep comment" : "Use mine", () => {
      Object.assign(real, { start: b.start, length: b.length, old: b.old, before: b.before, tag: b.tag });
      end();
      void apply({ ...real, state: "here" }, real);
    }),
    button("Drop mine", () => (forget(real), end())),
  );
  hang(b, card);
  shown.set(i.id, card);
}

async function apply(p: Placed, i: Item): Promise<void> {
  const b = blocks.find((o) => o.start === i.start && o.tag === i.tag) ?? blocks.find((o) => o.start <= i.start && o.start + o.length > i.start) ?? (p.state === "changed" ? blocks.find((o) => Math.abs(o.start - i.start) < 4) : undefined);
  if (!b || p.state === "lost") return;
  if (p.state === "changed") return clash(b, p);
  if (i.kind === "edit" && i.rough !== undefined) return void b.el.classList.add("ed-changed");
  if (i.kind === "edit") await show(b, i.new!);
  else if (i.kind === "delete") outer(b).classList.add("ed-gone"), shut(b);
  else if (i.kind === "comment") showNote(b, i);
  else {
    const list = i.side === "item";
    let at: Element = list ? b.el.closest("li")! : i.side === "before" || i.out ? topOf(b.el) : spot(b);
    if (i.side !== "before") while (at.nextElementSibling?.matches(".ed-new, .ed-note")) at = at.nextElementSibling;
    await showNew(b, i, at);
  }
}
function topOf(el: Element): HTMLElement {
  let e = el as HTMLElement;
  while (e.parentElement && e.parentElement !== article) e = e.parentElement;
  return e;
}

// ---- Turning it on and off

async function enter(): Promise<void> {
  setMode("on");
  root.dataset.editing = "";
  document.body.append(bar);
  const from = article?.querySelector<HTMLElement>("[data-copy-note]")?.dataset.copyNote;
  if (!article || !from) return path === "/edit/" ? void bar.remove() : tell();
  let got = await fetchSource(from);
  const body = (s: string) => s.slice(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(s)?.[0].length ?? 0);
  if (mode() !== "on") return;
  if (got === null) {
    say("The note's source couldn't be loaded, so it can't be edited now.", { words: "Try again", do: () => void enter() });
    return tell();
  }
  if (mark(body(got)) !== article.dataset.src) {
    say("The site has a newer version of this note.", { words: "Reload", do: () => location.reload() });
    return tell();
  }
  text = got;
  got = null;
  const file = article.querySelector<HTMLAnchorElement>('.about a[href*="/blob/main/"]')!.href.split("/blob/main/")[1];
  const kept = load(path);
  page = { path, title: article.querySelector("h1")!.textContent!.trim(), file: decodeURIComponent(file), source: from, mark: article.dataset.src!, items: (kept?.items ?? []).filter((i) => (i.kind === "comment" ? i.note : i.kind === "insert" ? i.new : true)) };
  blocks = collect(article, text);
  byEl = new Map(blocks.map((b) => [b.el, b]));
  for (const b of blocks) open(b);
  article.after(tools.el);
  if (!touch.matches) article.after(plus);

  const placed = page.items.map((i) => place(i, text));
  const live = placed.filter((i) => i.state === "done");
  if (live.length) {
    page.items = page.items.filter((i) => !live.some((l) => l.id === i.id));
    say(doneWords(live.length));
  }
  for (const i of page.items) {
    const p = placed.find((o) => o.id === i.id)!;
    // Its place may have moved; what it was written against stays as it was.
    if (p.state === "here") Object.assign(i, { start: p.start, before: p.before });
    await apply(p, p.state === "changed" ? { ...i, start: p.start } : i);
  }
  keep();
  goTo(sessionStorage.getItem("edit-go"));
  sessionStorage.removeItem("edit-go");
}

function leave(): void {
  flush();
  (document.activeElement as HTMLElement | null)?.blur?.();
  setMode("ready");
  const n = count();
  strip();
  tell();
  if (n) say(`${n === 1 ? "Your change is" : `Your ${n} changes are`} kept in this browser.`, { words: "Export", do: () => openPanel(hooks) });
}
/** Leaves the page as the site made it. */
function strip(): void {
  active = null;
  for (const el of shown.values()) el.remove();
  shown = new Map();
  ranges.clear();
  paint();
  for (const b of blocks) {
    outer(b).classList.remove("ed-active", "ed-changed", "ed-gone");
    restore(b);
    shut(b);
  }
  article?.querySelectorAll(".ed-line").forEach((l) => l.replaceWith(...l.childNodes));
  blocks = [];
  byEl = new Map();
  page = null;
  bar.remove();
  tools.el.remove();
  plus.remove();
  delete root.dataset.editing;
  delete root.dataset.typing;
}

function goTo(which: string | null): boolean {
  const i = which && page?.items.find((o) => o.id === which);
  if (!i) return false;
  const b = blocks.find((o) => o.start === i.start && o.tag === i.tag);
  const el = shown.get(i.id) ?? (b && outer(b));
  if (!el) return false;
  for (let d = el.closest("details"); d; d = d.parentElement!.closest("details")) d.open = true;
  el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  el.classList.add("ed-flash");
  setTimeout(() => el.classList.remove("ed-flash"), 1600);
  return true;
}

const hooks: Hooks = {
  go(where, i) {
    if (where === path && page) return goTo(i.id);
    sessionStorage.setItem("edit-go", i.id);
    setMode("on");
    if (where !== path) return false;
    void enter();
    return true;
  },
  discard(where, i) {
    if (where !== path || !page) {
      const p = load(where);
      if (p) save({ ...p, items: p.items.filter((o) => o.id !== i.id) });
      return tell();
    }
    const real = page.items.find((o) => o.id === i.id);
    if (!real) return;
    forget(real);
    shown.get(real.id)?.remove();
    shown.delete(real.id);
    ranges.delete(real.id);
    paint();
    const b = blocks.find((o) => o.start === real.start && o.tag === real.tag);
    if (b && (real.kind === "edit" || real.kind === "delete")) outer(b).classList.remove("ed-gone", "ed-changed"), restore(b), open(b);
    keep();
  },
  cleared() {
    if (page) {
      strip();
      void enter();
    }
    tell();
  },
  off() {
    const n = count();
    if (mode() === "on") leave();
    setMode(null);
    pen.remove();
    say(n ? "Editing is off. Your changes stay in this browser; turn it on again at /edit/." : "Editing is off. Turn it on again at /edit/.");
  },
};

// ---- Between two blocks: a plus in the margin

const plus = node("div", "ed ed-plus");
let gap: { top: HTMLElement; side: "before" | "after" } | null = null;
const plusButton = button("Add here", () => gap && beside(gap.top, gap.side), icon(ICON.add));
plusButton.setAttribute("aria-label", "Add text here");
plus.append(plusButton);
const FLOW = ":scope > :not(.trail, h1, .facts, .rest, .near, .turn, .onward, .about, script, style, .ed-note, [hidden])";
function hover(e: PointerEvent): void {
  if (e.pointerType !== "mouse" || !article || !page || plus.contains(e.target as Node)) return;
  const a = article.getBoundingClientRect(), pad = getComputedStyle(article);
  const left = a.left + parseFloat(pad.paddingLeft), right = a.right - parseFloat(pad.paddingRight);
  gap = null;
  if (e.clientX > left - 56 && e.clientX < right) {
    const list = [...article.querySelectorAll<HTMLElement>(FLOW)].filter((c) => c.offsetHeight > 0 && (c.matches(".ed-new") || blocks.some((b) => c.contains(b.el) || b.box === c)));
    let best = 1e9;
    list.forEach((c, i) => {
      const r = c.getBoundingClientRect(), next = list[i + 1]?.getBoundingClientRect();
      const y = next ? (r.bottom + next.top) / 2 : r.bottom + 10;
      const near = Math.abs(e.clientY - y);
      if (near < best) (best = near), (gap = { top: c, side: "after" }), (plus.style.top = `${y + scrollY}px`);
      if (i === 0 && Math.abs(e.clientY - r.top + 8) < best) (best = Math.abs(e.clientY - r.top + 8)), (gap = { top: c, side: "before" }), (plus.style.top = `${r.top - 10 + scrollY}px`);
    });
    // Close to the gap, or out in the margin beside it.
    if (best > (e.clientX < left ? 40 : 14)) gap = null;
    plus.style.left = `${left + scrollX}px`;
    plus.style.width = `${right - left}px`;
  }
  plus.toggleAttribute("data-on", !!gap);
}

// ---- What the reader does

const blockAt = (t: EventTarget | null): Block | null => {
  for (let e = t as Element | null; e && e !== article; e = e.parentElement) {
    const b = byEl.get(e);
    if (b) return b;
    // The words of a list item, pressed beside them.
    if (e.localName === "li") return blocks.find((o) => o.tag === "li" && o.el.parentElement === e) ?? null;
    if (e.matches(".ed-note, .ed-new")) return null;
  }
  return null;
};
const editing = (): boolean => !!page && "editing" in root.dataset;

document.addEventListener("pointerdown", (e) => {
  if (!editing()) return;
  const t = e.target as Element;
  if (t.closest(".ed:not(.ed-out), dialog, body > .top, #nav, #contents")) return;
  const b = blockAt(t);
  activate(b);
  if (b?.box) asSource(b), e.preventDefault();
}, true);
document.addEventListener("focusin", (e) => {
  if (!editing()) return;
  const b = blockAt(e.target);
  if (b && !(e.target as Element).closest(".ed")) activate(b), b.tied && remember(b);
});
article?.addEventListener("input", (e) => {
  const b = editing() ? blockAt(e.target) : null;
  if (!b?.tied || (e.target as Element).closest(".ed")) return;
  dirty = b;
  b.el.classList.add("ed-typed");
  root.dataset.typing = "";
  clearTimeout(later);
  later = window.setTimeout(flush, 200);
});
document.addEventListener("pointermove", (e) => {
  if (!editing()) return;
  if (e.movementX || e.movementY) delete root.dataset.typing;
  hover(e);
});
// In a note being edited a press on a link, a fold or a figure's words places the caret.
addEventListener("click", (e) => {
  if (!editing() || e.metaKey || e.ctrlKey) return;
  const t = (e.target as Element).closest("a, .try, summary");
  if (!t || t.closest(".ed:not(.ed-out)") || !article!.contains(t)) return;
  const b = blockAt(t);
  if (b?.tied || t.matches(".anchor")) e.preventDefault(), e.stopPropagation();
}, true);
addEventListener("pointerover", (e) => {
  const a = editing() && (e.target as Element).closest?.("article a");
  if (a && blockAt(a)) e.stopPropagation();
}, true);

article?.addEventListener("keydown", (e) => {
  const b = editing() ? active : null;
  if (!b?.tied || (e.target as Element).closest(".ed")) return;
  const picked = getSelection()!;
  if (e.key === "Escape") return b.el.blur(), activate(null);
  if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) return b.el.blur(), activate(null);
    if (["h1", "td", "th"].includes(b.tag)) return;
    const rest = document.createRange();
    rest.selectNodeContents(b.el);
    if (picked.rangeCount) rest.setStart(picked.getRangeAt(0).endContainer, picked.getRangeAt(0).endOffset);
    if (!rest.toString().trim()) return below(b);
    if (/^h\d$/.test(b.tag)) return;
    // In the middle: two paragraphs, or two items.
    const nl = b.tag === "li" ? `\n${/^[ \t]*(?:>[ \t]?)*[ \t]*(?:[-*+]|\d+[.)])[ \t]+/.exec(text.slice(text.lastIndexOf("\n", b.start - 1) + 1, b.start))?.[0].trimStart() ?? "- "}` : "\n\n";
    document.execCommand("insertText", false, nl);
    return;
  }
  const wrap = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey ? { b: "**", i: "*", e: "`" }[e.key.toLowerCase()] : undefined;
  if (wrap) {
    e.preventDefault();
    if (!picked.isCollapsed) document.execCommand("insertText", false, `${wrap}${wordsOf(picked.getRangeAt(0))}${wrap}`);
  }
});
document.addEventListener("keydown", (e) => {
  const typing = (e.target as Element).closest?.("input, textarea, select, [contenteditable]:not([contenteditable=false])");
  if (editing() && active && (e.metaKey || e.ctrlKey) && e.altKey && e.code === "KeyM") e.preventDefault(), comment(active);
  else if (e.key.toLowerCase() === "e" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !document.querySelector("dialog[open]") && mode()) e.preventDefault(), pen.click();
});

addEventListener("resize", () => tools.sync());
new ResizeObserver(() => editing() && tools.sync()).observe(document.body);
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => document.hidden && flush());
// The same note open in another tab, or this one brought back by the back button.
addEventListener("storage", (e) => {
  if (!isOurs(e.key)) return;
  if (page && (e.key === `edit:${path}` || e.key === null) && !document.hasFocus()) {
    strip();
    void enter();
  }
  tell();
});
addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  if (editing()) strip();
  if (mode() === "on") void enter();
  tell();
});
// Above the keyboard of a phone.
const view = window.visualViewport;
const lift = () => root.style.setProperty("--ed-lift", `${Math.max(0, Math.round(innerHeight - view!.height - view!.offsetTop))}px`);
view?.addEventListener("resize", lift);
view?.addEventListener("scroll", lift);

tell();
if (mode() === "on") {
  if ((document as { prerendering?: boolean }).prerendering) document.addEventListener("prerenderingchange", () => void enter(), { once: true });
  else void enter();
}

export const showPanel = (): void => openPanel(hooks);
