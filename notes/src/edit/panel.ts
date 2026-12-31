// The list of everything changed so far, on every note, and the way out of it: copy or save.
import { compare, place, type Item, type Page, type Placed } from "./changes.ts";
import { counts, nameOf, write, type Ready } from "./export.ts";
import { clear, pages, save } from "./store.ts";
import { button, icon, node, say } from "./ui.ts";

const sources = new Map<string, Promise<string | null>>();
/** A note's source as the site has it now. */
export const source = (url: string): Promise<string | null> => {
  if (!sources.has(url)) {
    const got = fetch(url, { cache: "no-cache" }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    sources.set(url, got);
    void got.then((t) => t === null && sources.delete(url));
  }
  return sources.get(url)!;
};
let build: Promise<string> | undefined;
const commit = (): Promise<string> => (build ??= fetch("/static/build.json", { cache: "no-cache" }).then((r) => r.json()).then((b) => b.commit as string).catch(() => ((build = undefined), "")));

/** Every note's changes with their places in its source of today. What has gone live in the meantime is dropped. */
export async function gather(): Promise<{ ready: Ready[]; done: number }> {
  let done = 0;
  const ready = await Promise.all(pages().map(async (page): Promise<Ready> => {
    const text = await source(page.source);
    if (text === null) return { page, source: null, items: page.items.map((i) => ({ ...i, state: "here" as const })) };
    const placed = page.items.map((i) => place(i, text));
    const left = placed.filter((i) => i.state !== "done");
    if (left.length < placed.length) {
      done += placed.length - left.length;
      save({ ...page, items: page.items.filter((i) => left.some((l) => l.id === i.id)) });
    }
    return { page, source: text, items: left.filter((i) => counts(i, text)) };
  }));
  return { ready: ready.filter((r) => r.items.length), done };
}

export const doneWords = (n: number): string => `${n === 1 ? "1 change is" : `${n} changes are`} on the site now, so ${n === 1 ? "it was" : "they were"} cleared.`;

/** A change in a line or two: what goes struck through, what is new marked. */
function gist(i: Placed): Node[] {
  const some = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n).replace(/\s\S*$/, "")}…` : s);
  if (i.kind === "comment") return [...(i.quote ? [node("q", "", some(i.quote, 120))] : []), node("p", "", i.note ?? "")];
  if (i.kind === "delete") return [node("p", "", node("del", "", some(i.old)))];
  if (i.kind === "insert") return [node("p", "", node("ins", "", some(i.new ?? "")))];
  if (i.rough !== undefined) return [node("p", "", some(i.rough))];
  const parts = compare(i.old, i.new ?? "");
  const p = node("p", "");
  parts.forEach(([kind, text], k) => {
    if (kind !== "same") return void p.append(node(kind === "gone" ? "del" : "ins", "", some(text)));
    const first = k === 0, last = k === parts.length - 1;
    if (text.length < 50) p.append(text);
    else if (first) p.append(`…${text.slice(-36).replace(/^\S*\s/, "")}`);
    else if (last) p.append(`${text.slice(0, 36).replace(/\s\S*$/, "")}…`);
    else p.append(`${text.slice(0, 24).replace(/\s\S*$/, "")} … ${text.slice(-24).replace(/^\S*\s/, "")}`);
  });
  return [p];
}

const VERB = { edit: "Edited", insert: "Added", delete: "Removed", comment: "Comment" };
const NOTE: Record<string, string> = { changed: "The site's text has changed here since", lost: "This text is no longer in the note" };

export interface Hooks {
  /** Changes on the open page are the page's to take back. */
  discard(path: string, item: Item): void;
  /** True when the place is on the open page. */
  go(path: string, item: Item): boolean;
  cleared(): void;
  off(): void;
}

let dialog: HTMLDialogElement | undefined;

export function openPanel(hooks: Hooks): void {
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.className = "ed ed-panel";
    dialog.setAttribute("aria-label", "Your changes");
    dialog.addEventListener("click", (e) => e.target === dialog && dialog!.close());
    document.body.append(dialog);
  }
  const box = dialog;
  const title = node("h2", "", "Your changes");
  title.tabIndex = -1;
  title.autofocus = true;
  const list = node("div", "ed-list");
  const foot = node("div", "ed-foot");
  const close = button("Close", () => box.close(), icon("M4 4l8 8M12 4l-8 8"));
  close.className = "ed-x";
  close.setAttribute("aria-label", "Close");
  box.replaceChildren(node("header", "", title, close), list, foot);

  let text = "";
  const copy = button("Copy", async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy"), 1800);
    } catch {
      say("The browser didn't let me copy. Save the file instead.");
    }
    foot.dataset.out = "";
  });
  copy.className = "ed-main";
  const store = button("Save as Markdown", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const d = new Date();
    a.download = `notes-changes-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    foot.dataset.out = "";
  });
  const wipe = button("Clear all", () => {
    if (wipe.dataset.sure === undefined) {
      wipe.dataset.sure = "";
      wipe.textContent = `Clear ${n === 1 ? "it" : `all ${n}`} for good?`;
      setTimeout(() => (delete wipe.dataset.sure, (wipe.textContent = "Clear all")), 4000);
      return;
    }
    clear();
    hooks.cleared();
    void fill();
  });
  wipe.className = "ed-quiet";
  const off = button("Turn editing off", () => {
    box.close();
    hooks.off();
  });
  off.className = "ed-quiet";
  foot.append(copy, store, node("span", "ed-gap"), wipe, off);

  let n = 0;
  const fill = async () => {
    copy.disabled = store.disabled = true;
    const [{ ready, done }, at] = await Promise.all([gather(), commit()]);
    if (done) say(doneWords(done));
    n = ready.reduce((sum, r) => sum + r.items.length, 0);
    title.textContent = n ? `${n} change${n === 1 ? "" : "s"}${ready.length > 1 ? ` on ${ready.length} notes` : ""}` : "No changes yet";
    copy.hidden = store.hidden = wipe.hidden = !n;
    if (!n) {
      const p = node("p", "ed-none", "Edits, additions and comments you make on any note are listed here, to copy or save as one Markdown file. They stay in this browser until then.");
      return void list.replaceChildren(p);
    }
    text = write(ready, { commit: at, day: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) });
    copy.disabled = store.disabled = false;
    list.replaceChildren(...ready.map((r) => group(r)));
  };
  const group = ({ page, items }: { page: Page; items: Placed[] }) => {
    const rows = [...items].sort((a, b) => a.start - b.start || a.made - b.made).map((i) => {
      const go = document.createElement("a");
      go.href = `${page.path}${i.section ? `#${i.section.id}` : ""}`;
      go.append(node("span", "ed-kind", node("b", "", VERB[i.kind]), ` ${i.kind === "insert" ? (i.side === "item" ? "list item" : "text") : nameOf(i.tag)}${i.section ? ` in ${i.section.text}` : ""}`), ...gist(i));
      if (NOTE[i.state]) go.append(node("span", "ed-warn", NOTE[i.state]));
      go.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey) return;
        if (hooks.go(page.path, i)) {
          e.preventDefault();
          box.close();
        }
      });
      const x = button("Discard", () => {
        hooks.discard(page.path, i);
        void fill();
      }, icon("M4 4l8 8M12 4l-8 8"));
      x.className = "ed-x";
      x.setAttribute("aria-label", `Discard this ${i.kind === "comment" ? "comment" : "change"}`);
      return node("li", `ed-row ed-${i.kind}`, go, x);
    });
    return node("section", "", node("h3", "", page.title), node("ul", "", ...rows));
  };
  if (!box.open) box.showModal();
  void fill();
}
