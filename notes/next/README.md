# notes/next

A trial of the notes site on Astro, holding one note. The live site is still
built by Quartz from `notes/content`; nothing here reaches it. Pull requests
build both and lay this one's pages over the Quartz build, so a preview serves
the note at its real address with its links working.

```sh
npm install
npm run dev      # http://localhost:3002/ml/serving-systems/prefix-caching
npm test         # figures against independent references
npm run check    # types
npm run build
```

- `src/content/` notes in MDX, with the live site's frontmatter
- `src/figures/<name>/` one figure each: `model.ts` (no DOM), `render.ts` (markup at
  build time), `client.ts` (a custom element), `style.css`
- `src/text/` components used inside sentences: a phrase that drives a figure
  (`Try`), a margin note (`Side`), a listing read from a tested file (`Listing`)
- `experiments/<note>/` scripts and recorded results behind the numbers
