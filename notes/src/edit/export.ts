// What leaves the browser: every change and comment as one Markdown document,
// written so that a person can read it and an LLM can carry it out.
import { compare, cut, cuts, diff, likeness, linesOf, type Page, type Placed } from "./changes.ts";

const SITE = "https://notes.elimelt.com";

export interface Ready {
  page: Page;
  /** The note's source as it is on the site now; null when it could not be read. */
  source: string | null;
  items: Placed[];
}

/** A fence longer than any in the text, so nothing inside can end it. */
function fence(text: string, lang = ""): string {
  const longest = Math.max(2, ...[...text.matchAll(/`{3,}/g)].map((m) => m[0].length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${lang}\n${text}\n${ticks}`;
}

/** The change in its sentence, with a few words either side. */
export function snippet(old: string, now: string, around = 48): string {
  const parts = compare(old, now);
  const cutTo = (s: string, end: boolean): string => {
    const line = s.replace(/\s*\n\s*/g, " ");
    if (line.length <= around) return line;
    return end ? `… ${line.slice(-around).replace(/^\S*\s/, "")}` : `${line.slice(0, around).replace(/\s\S*$/, "")} …`;
  };
  return parts
    .map(([kind, text], i) => {
      if (kind === "gone") return `[-${text}-]`;
      if (kind === "new") return `{+${text}+}`;
      if (i === 0) return cutTo(text, true);
      if (i === parts.length - 1) return cutTo(text, false);
      return text.length > 2 * around + 8 ? `${cutTo(text, false)}\n${cutTo(text, true)}` : text;
    })
    .join("");
}

const NAMES: Record<string, string> = { h1: "title", h2: "heading", h3: "heading", h4: "heading", li: "list item", td: "table cell", th: "table cell", pre: "code block", math: "formula", figure: "figure", summary: "fold", mermaid: "diagram", image: "picture" };
export const nameOf = (tag: string): string => NAMES[tag] ?? "paragraph";
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;
const quote = (s: string): string => s.split("\n").map((l) => `> ${l}`.trimEnd()).join("\n");
const short = (s: string, n = 600): string => (s.length > n ? `${s.slice(0, n).replace(/\s\S*$/, "")} …` : s);

/** Whether a change goes into the patch: its place in the source is certain. */
const sure = (r: Ready, i: Placed): boolean => r.source !== null && i.kind !== "comment" && i.state === "here" && !i.rough && !i.about;

function entry(r: Ready, i: Placed, n: number, commit: string): string {
  const { page, source } = r;
  const [from, to] = source === null || i.state === "lost" ? [0, 0] : linesOf(source, i);
  const lines = !from ? "" : from === to ? `line ${from}` : `lines ${from} to ${to}`;
  const what = nameOf(i.tag);
  const name = {
    edit: `Edit to the ${what}, ${lines}`,
    delete: `Remove the ${what}, ${lines}`,
    insert: i.side === "before" ? `New text before ${lines}` : i.side === "item" ? `New list item after ${lines}` : `New text after ${lines}`,
    comment: `Comment on the ${what}, ${lines}`,
  }[i.kind].replace(/,? $/, "");
  const url = `${SITE}${page.path}${i.section ? `#${i.section.id}` : ""}`;
  const line = from && commit ? `, [${lines}](https://github.com/elimelt/web/blob/${commit}/${encodeURI(page.file)}?plain=1#L${from}${to > from ? `-L${to}` : ""})` : "";
  const out = [`### ${n}. ${name}`, `${i.section ? `In [${i.section.text}](${url})` : `At the [top of the note](${url})`}${line}.`];
  if (i.state === "lost") out.push("This text is no longer in the file. It said:", fence(short(i.old), "text"));
  if (i.state === "changed") {
    out.push("The file has changed here since this was written, so it is not in the patch. It said:", fence(i.old, "text"));
    if (i.now !== undefined) out.push("It now says:", fence(i.now, "text"));
  }
  if (i.kind === "edit") {
    if (i.rough !== undefined) out.push("Not in the patch, because these words could not be matched to the Markdown. The source is:", fence(i.old, "text"), "On the page it should read:", fence(i.rough, "text"));
    else if (sure(r, i) && likeness(i.old, i.new ?? "") > 0.3 && i.tag !== "pre") out.push(fence(snippet(i.old, i.new ?? ""), "text"));
    else if (!sure(r, i)) out.push("It should say:", fence(i.new ?? "", "text"));
    else out.push("Rewritten as:", fence(i.new ?? "", "text"));
  }
  if (i.kind === "delete" && i.state === "here") out.push(fence(short(i.old, 300), "text"));
  if (i.kind === "insert") out.push(fence((i.new ?? "").trim(), "markdown"));
  if (i.kind === "comment") {
    if (i.quote) out.push(`On the words: “${i.quote.replace(/\s+/g, " ")}”`);
    out.push(quote(i.note ?? ""));
    if (i.state === "here") out.push("The source there:", fence(short(i.old), "text"));
    if (i.tag === "figure" && /<[A-Z]/.test(i.old)) {
      const file = /^<Listing[^>]*\sfile="([^"]+)"/.exec(i.old.trim())?.[1];
      out.push(file ? `The code shown is read from \`${file}\`, beside the note.` : `The figure's code is under \`${page.file.replace(/content\//, "src/figures/").replace(/\.mdx?$/, "/")}\`.`);
    }
  }
  return out.join("\n\n");
}

export function write(ready: Ready[], about: { commit: string; day: string }): string {
  const list = ready.filter((r) => r.items.length);
  const all = list.flatMap((r) => r.items);
  const comments = all.filter((i) => i.kind === "comment").length;
  const changes = all.length - comments;
  const patch = list
    .map((r) => (r.source === null ? "" : diff(r.page.file, r.source, cuts(r.items.filter((i) => sure(r, i)), r.source))))
    .filter(Boolean)
    .join("\n");
  const byHand = list.flatMap((r) => r.items.filter((i) => i.kind !== "comment" && !sure(r, i))).length;
  const counts = [changes && plural(changes, "change"), comments && plural(comments, "comment")].filter(Boolean).join(" and ");

  const steps: string[] = [];
  if (patch) steps.push("Save the patch at the end as `changes.patch` and run `git apply changes.patch` from the top of the repository. It holds every change listed below" + (byHand ? ` except ${byHand === 1 ? "one, which says so" : `${byHand}, which say so`}` : "") + ". If the files have changed since and it doesn't apply, `git apply --reject` applies the parts that still fit. Make the rest by hand from the list, around the newer wording.");
  if (byHand) steps.push(`Make the ${byHand === 1 ? "change that is" : "changes that are"} not in the patch by hand.`);
  if (comments) steps.push("Go through the comments. Each asks for something and leaves the wording open.");
  const out = [
    "# Changes to notes.elimelt.com",
    `${counts} on ${plural(list.length, "note")}, exported ${about.day}. Paths and line numbers are those of [elimelt/web](https://github.com/elimelt/web)${about.commit ? ` at commit \`${about.commit.slice(0, 10)}\`` : ""}.`,
    `To carry ${all.length === 1 ? "it" : "them"} out:`,
    steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
    `${changes ? "In the snippets, `[-this-]` goes and `{+this+}` is new. " : ""}\`notes/AGENTS.md\` says how notes are written and checked.`,
  ];
  let n = 1;
  for (const r of list) {
    out.push(`## ${r.page.title}`, `File: \`${r.page.file}\`  \nPage: ${SITE}${r.page.path}`);
    if (r.source === null) out.push("The note's source could not be read when this was exported, so there are no line numbers.");
    for (const i of [...r.items].sort((a, b) => a.start - b.start || a.made - b.made)) out.push(entry(r, i, n++, about.commit));
  }
  if (patch) out.push("## Patch", fence(patch, "diff"));
  return `${out.join("\n\n")}\n`;
}

/** Whether a change does anything at all. */
export const counts = (i: Placed, source: string): boolean => i.kind === "comment" ? !!i.note?.trim() : !!cut(i, source) && !(i.kind === "edit" && i.new === i.old);
