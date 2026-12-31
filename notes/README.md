# Elijah's Notes

This directory contains my technical notes and the source for
[notes.elimelt.com](https://notes.elimelt.com). The notes are ordinary Markdown,
can be edited as an [Obsidian](https://obsidian.md/) vault, and are published as
a site built with [Astro](https://astro.build/).

Much of the information is paraphrased from textbooks, papers, and lectures. I
claim no ownership over those sources. The collection is a work in progress; if
you have a question or correction, feel free to [reach out](https://elimelt.com/contact).

## Local development

Node.js 22.18 or newer. From `notes/`:

```sh
npm ci
npm run dev                                 # http://localhost:3002, one page at a time
npm test                                    # the figures' and the site's tests; add a path for a part
NOTES_ONLY=systems/networks npm run build   # only the notes under a path, about 15 seconds
npm run build                               # the whole site into public/, about a minute and a half
```

`npm run build` runs `scripts/build.sh`, which is also what the deploy and every
pull request's preview run. In order:

1. `scripts/catalog.py check` holds tags, categories and links to `.notes/taxonomy.yml`.
2. `npm test`.
3. `astro build` makes the pages. `astro.config.mjs` and `src/site/` hold what
   is particular to these notes: addresses, `[[links]]`, callouts, notebooks.
4. `scripts/after.mjs` writes the redirects from old addresses (frontmatter
   `aliases`, `.notes/legacy-tags.txt`, `.notes/retired-tags.txt`, and pages of
   the first site in `docs/`), the notes' sources and the search index.
5. `scripts/check-output.mjs` reads the result back. It fails on a link or
   heading that leads nowhere, on a changed `date`, `updated` or alias
   (`.notes/before.json`), and on any address the site has ever had that no
   longer answers (`.notes/addresses.txt`).

A pull request's preview has `/look/`: `/look/?p=/<address>` shows a page at phone
and desktop width, and `/look/?all` lists every page with errors or sideways
scrolling.

## Editing on the page

Open `/edit/` once in a browser and turn editing on. Every note then has a
pencil in its bar (or press `E`): click text to type in it, add Markdown between
paragraphs, remove a block, or comment on a block or on selected words. Changes
stay in that browser until they are exported.

**Export** copies or saves one Markdown document. It lists each change with its
section, file, line and words, then the comments, and ends with a patch for
`git apply`. Changes that reach the site are cleared from the browser by
themselves.

The build marks each block with its place in the source (`data-md`, from
`src/site/markdown.ts`), and `src/edit/` ties the words on the page to it. Only
browsers with editing on load that code.

## Code and benchmarks

Use a fenced code block for a short example that belongs in the narrative. Put
a reusable program or benchmark harness under `content/` beside its note, link
the source file from the note, and include the exact build or run command. Files
under `content/` are published as static assets; the site does not execute them.

Start empirical work from the benchmark template:

```sh
npm run new:note -- content/path/benchmark.md \
  --template benchmark \
  --title "Benchmark title" \
  --category "Performance Engineering" \
  --tags benchmarks
```

Record the environment, workload, controls, warmup, repetitions, units, and
variability. Commit the source and measured results, then run
`npm run validate:notes` and `npm run build`. The complete artifact-selection
and publication policy lives in `.notes/artifacts.yml`.

## Writing a note

A note is `content/<path>.md`, or `.mdx` when it holds figures or the parts
below. Its address is its path in lower case.

- Links are `[[path/or/name|words]]`, `[[note#Heading|words]]` or
  `[words](/path#heading)`. A dead one fails the build.
- Maths is `$…$` and `$$…$$`, diagrams are ` ```mermaid ` fences, and callouts are
  Obsidian's (`> [!note]- Title`).
- A `.mdx` note has no imports. A tag is found by its name: first in the note's
  own `src/figures/<path>/`, then in `src/components/`.
- In `.mdx`, write `\{` and `\<` for a literal brace or angle bracket in prose.

| Shared part | Use |
| --- | --- |
| `<Side>…</Side>` | a margin note, straight after the sentence it belongs to |
| `<Try on="id" do="state">words</Try>` | words that put figure or listing `id` into a state |
| `<Listing id="code" file="x-experiments/x.py" lines="10-38" />` | code read from a tested file |
| `<Key c="blue">words</Key>` | a term with the colour it has in the figures |

### Figures

A figure lives with its note's path in `src/figures/<path>/<name>/`:

- `model.ts`: the algorithm or data, with no DOM, and `model.test.ts` beside it
- `render.ts`: the finished figure's markup, made at build time
- `client.ts`: `define("tag-name", (root) => …)` from `#lib/figure.ts` makes it interactive
- `style.css`: its styles, scoped under the tag
- `<Name>.astro`: a few lines that put these together

`src/figures/ml/serving-systems/prefix-caching/` has five. Use the colours in
`src/styles/note.css`, which have dark values.

The figures of the site before this one are kept in `quartz-site/plugins/mdx/`.
No page uses them and the build doesn't read them. Some of the experiment scripts
beside the notes still do, to check a figure's model or write its data.

## Getting around

The tree beside each page, the small graph on it and the map at `/graph/` are
worked out from the notes on every build. There is no list to keep.

- **Tree** (`src/site/site.ts`): folders and notes come in the order in which the
  folder's `index` links them, then by address. Folders numbered by name
  (`0-foundation`) keep that order. A folder without an `index` and with one note
  in it gives way to the note.
- **Map** (`src/site/map.ts`): a region for each `subject/section`, with notes that
  link to each other placed close together. `src/client/atlas.ts` draws it.
- **Hidden notes**: `hidden: true` in a note's frontmatter, or a file named
  `.hidden` in a folder, takes notes out of the tree, map, search, tags, feed,
  sitemap and folder pages, and asks search engines not to index them. Their
  addresses still work.
- **Colours**: `ARC` in `site.ts` gives each subject its stretch of the colour circle.

## Notebooks

A link to a notebook in a paragraph of its own shows the notebook in the note,
folded: its text, code and recorded output, straight from the checked-in file.
Author and execute the notebook under `content/` beside its note.

Scaffold notebooks from the tracked templates instead of copying an existing
experiment:

```sh
npm run new:notebook -- content/ml/example/topic.ipynb \
  --template experiment \
  --title "Topic experiment" \
  --category "Machine Learning" \
  --tags classification training \
  --sources https://example.org/paper https://example.org/dataset \
  --description "Measure how the method behaves on a small public dataset."
```

Available templates are `experiment`, `derivation`, and `benchmark`. List them
from the CLI so newly added templates appear automatically:

```sh
npm run new:notebook -- --list-templates
```

Template files live in `notebook-templates/`; adding another `.ipynb` there makes
it available to the generator without a code change.

If you want executed outputs checked into the notebook itself, use a local
Python 3.12 environment and run the executor directly:

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -U pip
.venv/bin/python -m pip install numpy pandas matplotlib torch datasets nbclient ipykernel
.venv/bin/python scripts/execute_notebooks.py content/path/to/notebook.ipynb
```

The executor suppresses Python warnings and common Hugging Face progress noise,
then removes warning streams from stored outputs. Templates include the same
setup so interactive Jupyter runs remain quiet. To clean warning output already
stored in one or more notebooks without rerunning their experiments:

```sh
.venv/bin/python scripts/execute_notebooks.py --clean-only \
  content/path/to/first.ipynb content/path/to/second.ipynb
```

The `.ipynb` file is the source of truth. Link it from its note in a paragraph
of its own:

```markdown
[Open the executable companion notebook](/ml/deep-learning/topic.ipynb)
```

The complete workflow for a new embedded companion is:

1. Run `npm run new:notebook` with the appropriate template.
2. Replace template prompts with code, math, provenance, and interpretation.
3. Execute it with `npm run execute:notebooks -- content/path/topic.ipynb`.
4. Add `[Open the executable companion](/path/topic.ipynb)` to its parent note.
5. Run `npm run test:notebooks` and `npm run build`.
6. Commit the `.ipynb` and its note.

## Embedding the graph

The build publishes a full-viewport graph at `https://notes.elimelt.com/graph/`.
It leaves out notes with no links and opens notes in a new tab. Embed it with:

```html
<iframe
  src="https://notes.elimelt.com/graph/"
  title="Elijah's notes graph"
  loading="lazy"
  style="width: 100%; height: 720px; border: 0"
></iframe>
```

Append `?target=top` when node selection should navigate the containing window
instead of opening a new tab.

## Writing and organizing notes

- Put publishable Markdown and attachments in `content/`.
- Use YAML front matter for `title`, `category`, `tags`, and `date`.
- Link related notes with Obsidian wikilinks, for example
  `[[algorithms/graphs/BFS|breadth-first search]]`. The links also draw the graph.
- Use `draft: true` in front matter to keep an unfinished note out of the
  published site.
- Use `content/templates/` as the starting point for new concept, paper, and
  benchmark notes. The build ignores that directory.
- Treat `.notes/` as the repository's authoring contract. `prose.yml`,
  `content.yml`, `frontmatter.yml`, and `artifacts.yml` define the target style
  for future notes and for the backfill of existing notes.
- Use `npm run new:note -- ...` to scaffold a note from one of the tracked
  templates instead of copying and editing template files by hand.
- Styles are in `src/styles/note.css`, layouts in `src/layouts/`.

### Scaffolding a note

```sh
npm run new:note -- content/algorithms/example.md \
  --template concept \
  --title "Example title" \
  --category "Algorithms" \
  --tags graphs proofs
```

### Categories, tags and links

`npm run catalog -- <command>` looks at and changes how the notes are organized.
It reads the content files and nothing else, so it does not depend on the site
generator. Notes can be named by path, id, or any unique part of an id.

| Command | What it does |
| --- | --- |
| `summary` | Counts of notes, categories, tags and links by place |
| `tags [tag]`, `categories [name]` | How each one is used, or the notes that carry it |
| `note <note>` | One note's tags, each link with its line and place, and what links to it |
| `links end`, `links unlinked`, `links broken` | Notes whose links wait in a list at the end, notes that no other text links, and dead links |
| `map` | Writes `work/catalog.html`, a page that shows every note with its tags and the position of each link |
| `rename-tag <old> <new>` | Renames or merges a tag everywhere and keeps its old page working |
| `check [note]` | Reports what breaks the rules below |

`check` fails on a category or tag that is not in `.notes/taxonomy.yml`, a tag on
fewer than three notes, more than five tags, a broken link, and a note with more
links in a list at its end than in its text (or more than three). The site build
runs it, so a pull request that breaks a rule fails; a deploy of `main` only
warns. Hidden notes are checked too, but don't count towards a tag.

Two files hold the decisions:

- `.notes/taxonomy.yml` lists every category and tag with what it covers.
- `.notes/retired-tags.txt` says where the page of a former tag leads.

`linkdiscovery/` is a separate experiment that finds related pairs of notes with
an embedding model. It says which notes may belong together, not where in the
text a link would help.

### Agent-facing workflow

- Read `AGENTS.md` first if you are using an LLM coding agent.
- `npm run validate:notes` checks changed Markdown files, their tags and their links.
- `npm run validate:notes:all` scans the full corpus backlog.
- Run `npm run build` after changes that affect rendering, assets, math, or
  note structure.

## Repo-specific gotchas

- `docs/` holds the first version of the site, still served under `/docs/`.
- `npm run validate:notes` validates Markdown and MDX notes, not raw `.ipynb` files.
- Keep `node_modules/`, `public/`, `.venv/`, and `work/notebook-data/` out of Git.

## Deploys

Pushes to `main` that touch `notes/` trigger `.github/workflows/notes-deploy.yml`
at the repository root. It builds `public/` and publishes it to Cloudflare Pages.
Pull requests that touch `notes/` get a preview of the whole site.

## Optional research utilities

The scripts under `scripts/` for embeddings, semantic search, text cleanup, and
related experiments are independent of the website build. Run them directly with
Python and install their optional dependencies as needed; they are intentionally
not part of the deployment toolchain.
