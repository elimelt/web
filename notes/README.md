# Elijah's Notes

This directory contains my technical notes and the source for
[notes.elimelt.com](https://notes.elimelt.com). The notes are ordinary Markdown,
can be edited as an [Obsidian](https://obsidian.md/) vault, and are published as
a connected knowledge garden with [Quartz](https://quartz.jzhao.xyz/).

Much of the information is paraphrased from textbooks, papers, and lectures. I
claim no ownership over those sources. The collection is a work in progress; if
you have a question or correction, feel free to [reach out](https://elimelt.com/contact).

## Local development

Requirements:

- Git
- Node.js 22 or newer
- npm

Optional notebook tooling:

- Python 3.12 is the safest choice for local notebook execution because the
  current notebook stack uses `torch` and related wheels that are not equally
  available on newer Python releases.

From `notes/`, run:

```sh
npm run dev
```

The first run checks out the Quartz commit pinned in `scripts/quartz.sh` (on
the `v5` branch) into the ignored `.quartz/` directory and installs its locked
dependencies. The pin keeps upstream changes from breaking the build; to update
Quartz, change `QUARTZ_REF` there and rebuild. Quartz then serves the site at
`http://localhost:8080` and rebuilds it as content changes. Stop it with
<kbd>Ctrl</kbd>+<kbd>C</kbd>.

To create the same production output that is deployed:

```sh
npm run build
```

After adding or changing a Quartz plugin in `quartz.config.yaml`, run
`npm run sync:quartz` and commit the updated `quartz.lock.json`.

The build then post-processes `public/` for search engines and speed:

- `scripts/write_redirects.py` turns frontmatter `aliases` and old URLs (tag
  names listed in `quartz-site/legacy-tags.txt` and pages of the old site in
  `docs/`) into 301s in `_redirects`, replacing Quartz's `noindex` alias pages.
  Tags in `.notes/retired-tags.txt` get a small forwarding page each, because
  Cloudflare Pages allows 2,000 redirects and most are in use.
- `scripts/add_image_dimensions.py` adds `width`, `height` and lazy-loading
  hints to images.
- `scripts/self_host_katex.py` serves KaTeX's stylesheet and fonts from
  `static/katex/<version>/` instead of jsDelivr. `KATEX_VERSION` in
  `scripts/quartz.sh` must match the KaTeX bundled in the latex plugin.
- `scripts/fix_sitemap_lastmod.py` sets each sitemap `lastmod` from the note's
  `updated` (or `date`) frontmatter, and tag and folder pages from their newest
  note, so bump `updated` when a note changes.
- `scripts/validate_seo_output.py` fails the build on a wrong canonical URL,
  a `noindex` page, or a redirect that misses, chains or hides a page.

The generated site is written to `public/`. Both `.quartz/` and `public/` are
disposable and ignored by Git. To try a different Quartz branch, tag or commit,
set `QUARTZ_REF` (the checkout is replaced when it changes):

```sh
QUARTZ_REF=<tag-or-commit> npm run dev
```

To validate repo-specific note rules before a larger edit or backfill pass:

```sh
npm run validate:notes
```

To scan the full corpus instead of only changed Markdown files:

```sh
npm run validate:notes:all
```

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

## Interactive notes (MDX)

A note can hold interactive figures by using the `.mdx` extension instead of
`.md`. Everything else stays the same: frontmatter, wikilinks, callouts, math,
Mermaid, aliases and the published URL all work as they do in a `.md` note.
Place a component on its own lines at the top level of the note:

```mdx
<BenchmarkNoise />
```

- Components live in `quartz-site/plugins/mdx/src/components/<name>/`. Each
  has a `component.ts` that names its tag, a `render.ts` that returns the
  figure's full HTML at build time, a `client.ts` whose `mount(element)` makes
  it interactive, and a `style.scss` for its styles. The build finds each
  directory by itself, so there is no registry to edit. The plugin's
  [README](quartz-site/plugins/mdx/README.md) covers adding a component and the
  shared toolkit (frame, buttons, sliders, colors and browser helpers).
- Pages only load a component's script when the component is on the page, and
  the build-time markup means nothing moves when the script arrives.
- Attribute values must be literals (`seed={7}`, `label="x"`). Imports,
  exports, inline JSX and `{expressions}` fail the build with the line at fault;
  write a literal brace as `\{` or put it in code. `{/* comments */}` are
  dropped.
- `scripts/quartz.sh` builds the plugin before every site build, so its
  bundled output (`dist/`, `quartz-site/static/mdx/`) is not committed. To run
  a component's tests, run `npm install && npm run build && npm test` in
  `quartz-site/plugins/mdx`.
- To rework a note end to end, follow
  [the enhance-note guide](../.claude/skills/enhance-note/SKILL.md).

At build time `scripts/prepare_mdx.py` renames each `.mdx` note to `.md` in
Quartz's copy of the content and marks it `mdx: true`, because Quartz only reads
`.md` files. The mdx plugin then replaces each component tag before any other
plugin sees the note.

## Notebook-backed and embedded notes

Notebook pages use the
[`quartz-jupyter-embed`](https://github.com/vazome/quartz-jupyter-embed) plugin:

1. Author and execute the notebook under `content/` beside its related note.
2. Choose a standalone notebook page or an embedded-only companion.
3. Run `scripts/render_notebooks.py` to generate standalone wrappers and prepare
   notebook metadata.
4. Let Quartz render Markdown, code, tables, plots, and stored outputs directly
   from the checked-in notebook JSON.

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

Embedded-only companions are the default. Pass `--standalone` when the notebook
should have its own graph node and page. Template files live in
`notebook-templates/`; adding another `.ipynb` there makes it available to the
generator without a code change.

The normal site commands already do the render step for you:

```sh
npm run dev
npm run build
```

If you only need to refresh notebook-derived Markdown without a full site
build:

```sh
python3 scripts/render_notebooks.py
```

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

The `.ipynb` file is the source of truth. For a standalone notebook page, omit
`notebook_page` or set it to `true` in the first Markdown cell's YAML
frontmatter. The generated `.md` sibling contains only page metadata and the
public source link and should not be edited by hand.

To embed a notebook inside an existing note without creating another page, put
this frontmatter in the notebook's first Markdown cell:

```yaml
---
notebook_page: false
---
```

The notebook may share the note's stem, for example `topic.md` and
`topic.ipynb`. Add its content-root-relative link to the Markdown note in a
paragraph of its own:

```markdown
[Open the executable companion notebook](/ml/deep-learning/topic.ipynb)
```

During the build, that link is replaced by the rendered notebook, including
stored code outputs, tables, HTML, and plots. The root-relative source asset is
also published, and the notebook header links to it. Run
`python3 scripts/render_notebooks.py` after changing the notebook, then run
`npm run build` to seed the offline embed cache and verify the result.

The complete workflow for a new embedded companion is:

1. Run `npm run new:notebook` with the appropriate template.
2. Replace template prompts with code, math, provenance, and interpretation.
3. Execute it with `npm run execute:notebooks -- content/path/topic.ipynb`.
4. Add `[Open the executable companion](/path/topic.ipynb)` to its parent note.
5. Run `npm run render:notebooks`, `npm run test:notebooks`, and `npm run build`.
6. Commit the `.ipynb`, parent note, and any generated wrapper for a standalone notebook.

## Embedding the graph

The build publishes a full-viewport graph at `https://notes.elimelt.com/graph/`.
It reads the same content index as Quartz, excludes unconnected nodes from the
visualization, and opens notes in a new tab. Embed it without the surrounding
Quartz layout:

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
  `[[algorithms/graphs/BFS|breadth-first search]]`. Quartz turns these links into
  backlinks and graph edges.
- Use `draft: true` in front matter to keep an unfinished note out of the
  published site.
- Use `content/templates/` as the starting point for new concept, paper, and
  benchmark notes. Quartz ignores that directory during site generation.
- Treat `.notes/` as the repository's authoring contract. `prose.yml`,
  `content.yml`, `frontmatter.yml`, and `artifacts.yml` define the target style
  for future notes and for the backfill of existing notes.
- Use `npm run new:note -- ...` to scaffold a note from one of the tracked
  templates instead of copying and editing template files by hand.
- Put site-wide visual overrides in `quartz-site/custom.scss` and Quartz layout
  changes in `quartz.config.yaml`.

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
| `note <note>` | One note's tags, each link with its line and place, what links to it, and its link proposals |
| `links end`, `links unlinked`, `links broken` | Notes whose links wait in a list at the end, notes that no other text links, and dead links |
| `map` | Writes `work/catalog.html`, a page that shows every note with its tags and the position of each link |
| `proposals [note]` | Recorded decisions on where a link belongs, and why |
| `weave <note> [--write]` | Carries out a note's proposals: puts the links in the text and trims the list at the end |
| `rename-tag <old> <new>` | Renames or merges a tag everywhere and keeps its old page working |
| `check [note]` | Reports what breaks the rules below |

`check` fails on a category or tag that is not in `.notes/taxonomy.yml`, a tag on
fewer than three notes, more than five tags, a broken link, and a note with more
links in a list at its end than in its text (or more than three). The site build
runs it, so a pull request that breaks a rule fails; a deploy of `main` only
warns. Notes that had such a list when the rule began are in
`.notes/links-to-weave.txt`, and the build lets those through until they are
rewritten.

Three files hold the decisions:

- `.notes/taxonomy.yml` lists every category and tag with what it covers.
- `.notes/link-proposals.jsonl` holds the link decisions from a reading of every
  note in December 2026. Before rewriting a note, run
  `npm run catalog -- proposals <note>` and place those links in the new text.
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
- If you edit notebooks, regenerate their wrappers before validation.

## Repo-specific gotchas

- `scripts/quartz.sh` mirrors `docs/` into the built site for legacy
  URLs.
- `npm run validate:notes` validates Markdown and MDX notes, not raw `.ipynb` files.
- Keep `.quartz/`, `public/`, `.venv/`, and `work/notebook-data/` out of Git.

## How the build works

This directory keeps only site-specific Quartz configuration. The
`scripts/quartz.sh` wrapper bootstraps a cached upstream Quartz checkout, syncs
`content/` and the local configuration into it, and invokes the Quartz CLI. This
keeps this directory small while avoiding a locally maintained static-site
generator.

Pushes to `main` that touch `notes/` trigger `.github/workflows/notes-deploy.yml`
at the repository root. It builds `public/` and publishes it to the homelab,
where Caddy serves notes.elimelt.com (see `infra/sites/README.md`). Pull requests
that touch `notes/` run the same build without publishing.

## Optional research utilities

The scripts under `scripts/` for embeddings, semantic search, text cleanup, and
related experiments are independent of the website build. Run them directly with
Python and install their optional dependencies as needed; they are intentionally
not part of the deployment toolchain.
