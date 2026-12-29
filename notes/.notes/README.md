This directory is the authoring contract for the notes.

- `style-guide.md` is the prose style guide, with examples. Read it first.
- `prose.yml` encodes the same voice and sentence-level rules for scripts.
- `content.yml` defines evidence, citation, and note-structure rules.
- `frontmatter.yml` defines metadata conventions for new and backfilled notes.
- `taxonomy.yml` lists the categories and tags a note may use.
- `link-proposals.jsonl` records where links belong in each note, and why.
- `retired-tags.txt` says where the pages of former tags lead.
- `artifacts.yml` defines when and how to add code, benchmarks, and notebooks.

`npm run catalog -- -h` lists the commands that read and change `taxonomy.yml` and the
two files after it.

The files are intentionally machine-readable so future cleanup and backfill
scripts can consume them directly.
