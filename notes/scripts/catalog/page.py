"""One local page to look over every note: its category, tags and link positions.

The strip beside each note is the note from its first word to its last, with a
mark for each link in the text. The box after it holds the links that stand in
a list at the end, so a glance down the column shows which notes need work.
"""

from __future__ import annotations

import json

from . import check, proposals, taxonomy
from .corpus import Corpus


def data(corpus: Corpus) -> dict[str, object]:
    vocabulary = taxonomy.load()
    decisions: dict[str, list[dict[str, str]]] = {}
    for item in proposals.load():
        state = proposals.status(item, corpus)
        if state in {"open", "moved"}:
            decisions.setdefault(item.note, []).append(
                {
                    "do": item.do,
                    "target": item.target,
                    "why": item.why,
                    "at": item.to or item.at,
                    "anchor": item.anchor,
                    "state": state,
                }
            )
    inbound = corpus.inbound()
    return {
        "tags": {tag: entry.covers for tag, entry in vocabulary.tags.items()},
        "categories": {name: entry.covers for name, entry in vocabulary.categories.items()},
        "notes": [
            {
                "id": note.id,
                "title": note.title,
                "category": note.category or "(none)",
                "tags": note.tags,
                "words": note.words,
                "hub": note.is_hub,
                "waiting": check.links_wait_at_end(note),
                "links": [
                    [round(link.position, 3), link.place, link.resolved or link.target, link.label]
                    for link in note.links
                ],
                "from": sorted({source.id for source, _ in inbound[note.id]}),
                "proposals": decisions.get(note.id, []),
            }
            for note in corpus.published
        ],
    }


def render(corpus: Corpus) -> str:
    payload = json.dumps(data(corpus), ensure_ascii=False).replace("</", "<\\/")
    return TEMPLATE.replace("/*DATA*/null", payload)


TEMPLATE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Notes catalog</title>
<style>
:root { color-scheme: light dark; --ink: light-dark(#1b1b19, #ececec); --dim: light-dark(#6b6b66, #9c9c9c);
  --line: light-dark(#e2e2de, #303030); --fill: light-dark(#f3f3f0, #1f1f1f);
  --text: light-dark(#1f5fbf, #8ab4ff); --end: light-dark(#c2571a, #f0a266); }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 76rem; padding: 1.5rem; color: var(--ink); font: 15px/1.45 system-ui, sans-serif; }
h1 { font-size: 1.25rem; margin: 0 0 .25rem; }
.dim { color: var(--dim); }
.controls { position: sticky; top: 0; display: flex; flex-wrap: wrap; gap: .5rem; align-items: center;
  padding: .75rem 0; background: Canvas; border-bottom: 1px solid var(--line); z-index: 1; }
input[type=search], select { font: inherit; padding: .3rem .5rem; border: 1px solid var(--line); border-radius: 4px;
  background: Canvas; color: inherit; }
input[type=search] { flex: 1 1 14rem; }
.row { display: grid; grid-template-columns: minmax(14rem, 1.3fr) minmax(12rem, 1fr) minmax(12rem, 1fr); gap: 1rem;
  padding: .55rem 0; border-bottom: 1px solid var(--line); align-items: center; }
.row button.title { all: unset; cursor: pointer; font-weight: 600; }
.row button.title:focus-visible, .tag:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }
.tag { all: unset; cursor: pointer; margin: 0 .5rem .1rem 0; color: var(--text); white-space: nowrap; }
.tag.unknown { color: var(--end); }
.detail { grid-column: 1 / -1; background: var(--fill); border-radius: 6px; padding: .75rem 1rem; }
.detail h2 { font-size: .9rem; margin: .5rem 0 .2rem; }
.detail ul { margin: 0; padding-left: 1.1rem; }
.detail li { margin: .3rem 0; overflow-wrap: anywhere; }
mark { background: none; color: var(--text); text-decoration: underline; }
svg { width: 100%; height: 26px; display: block; }
@media (max-width: 720px) { .row { grid-template-columns: 1fr; gap: .3rem; } }
</style>
</head>
<body>
<h1>Notes catalog</h1>
<p class="dim" id="count"></p>
<div class="controls">
  <input type="search" id="query" placeholder="Title, path or tag" aria-label="Title, path or tag">
  <select id="category" aria-label="Category"></select>
  <select id="tag" aria-label="Tag"></select>
  <label><input type="checkbox" id="waiting"> links wait at the end</label>
  <label><input type="checkbox" id="open"> open proposals</label>
</div>
<p id="about" class="dim"></p>
<main id="rows"></main>
<script>
const data = /*DATA*/null;
const $ = (id) => document.getElementById(id);
const el = (name, props = {}, ...children) => {
  const node = Object.assign(document.createElement(name), props);
  node.append(...children);
  return node;
};
const count = (list) => list.reduce((map, key) => map.set(key, (map.get(key) ?? 0) + 1), new Map());
const byCount = (map) => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

const tags = count(data.notes.flatMap((n) => n.tags));
const categories = count(data.notes.map((n) => n.category));
for (const [id, label, entries] of [["category", "Every category", categories], ["tag", "Every tag", tags]]) {
  $(id).append(new Option(label, ""), ...byCount(entries).map(([name, n]) => new Option(`${name} (${n})`, name)));
}

function strip(note) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 300 26");
  svg.setAttribute("preserveAspectRatio", "none");
  const inText = note.links.filter((l) => l[1] !== "related" && l[1] !== "sources");
  const atEnd = note.links.length - inText.length;
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${inText.length} links in the text, ${atEnd} in a list at the end`);
  const rect = (x, y, w, h, fill) => {
    const r = document.createElementNS(ns, "rect");
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, fill })) r.setAttribute(k, v);
    svg.append(r);
  };
  rect(0, 12, 240, 2, "var(--line)");
  for (const [position] of inText) rect(position * 237, 4, 2.5, 18, "var(--text)");
  for (let i = 0; i < atEnd; i++) rect(250 + i * 4.5, 4, 2.5, 18, "var(--end)");
  return svg;
}

function detail(note) {
  const box = el("div", { className: "detail" });
  if (note.proposals.length) {
    box.append(el("h2", { textContent: "Open proposals" }), el("ul", {}, ...note.proposals.map((p) => {
      const item = el("li", {}, el("strong", { textContent: p.do }), ` ${p.target}. ${p.why}`);
      if (p.at) {
        const [before, ...after] = p.at.split(p.anchor);
        item.append(el("br"), el("span", { className: "dim" }, before,
          el("mark", { textContent: p.anchor }), after.join(p.anchor)));
      }
      if (p.state === "moved") item.append(el("em", { textContent: " The text has changed since." }));
      return item;
    })));
  }
  box.append(el("h2", { textContent: "Links" }), el("ul", {}, ...note.links.map(([position, place, target, label]) =>
    el("li", {}, `${place === "related" || place === "sources" ? "end" : Math.round(position * 100) + "%"} · ${label} → ${target}`))));
  box.append(el("h2", { textContent: `Linked from ${note.from.length}` }), el("p", { className: "dim", textContent: note.from.join(", ") }));
  return box;
}

function row(note) {
  const title = el("button", { className: "title", textContent: note.title, ariaExpanded: "false" });
  const chips = el("div", {}, ...note.tags.map((tag) => el("button", {
    className: tag in data.tags ? "tag" : "tag unknown", textContent: tag,
    onclick: () => { $("tag").value = tag; draw(); },
  })));
  const line = el("div", { className: "row" },
    el("div", {}, title, el("div", { className: "dim", textContent: note.id })),
    el("div", {}, el("div", { className: "dim", textContent: note.category }), chips), strip(note));
  let open = null;
  title.onclick = () => {
    if (open) { open.remove(); open = null; } else line.append(open = detail(note));
    title.ariaExpanded = String(Boolean(open));
  };
  return line;
}

function draw() {
  const words = $("query").value.toLowerCase().split(/\s+/).filter(Boolean);
  const [category, tag] = [$("category").value, $("tag").value];
  const shown = data.notes.filter((n) => {
    const text = `${n.title} ${n.id} ${n.tags.join(" ")}`.toLowerCase();
    return words.every((w) => text.includes(w)) && (!category || n.category === category)
      && (!tag || n.tags.includes(tag)) && (!$("waiting").checked || n.waiting)
      && (!$("open").checked || n.proposals.length);
  });
  $("count").textContent = `${shown.length} of ${data.notes.length} notes, ${tags.size} tags, ${categories.size} categories. `
    + "Blue marks are links in the text, orange marks are links in a list at the end.";
  $("about").textContent = [data.categories[category], data.tags[tag]].filter(Boolean).join(" ");
  $("rows").replaceChildren(...shown.map(row));
}
for (const id of ["query", "category", "tag", "waiting", "open"]) $(id).oninput = draw;
draw();
</script>
</body>
</html>
"""
