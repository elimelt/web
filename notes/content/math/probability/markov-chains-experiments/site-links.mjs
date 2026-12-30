// Writes site-links.json: every listed note of this site and the notes it links
// to, read by the site's own link code. Section pages are left out, and a link
// that a note makes twice counts once.
//   node site-links.mjs <path to notes/> > site-links.json
import { pathToFileURL } from "node:url";

const { notesMap } = await import(pathToFileURL(`${process.argv[2]}/src/site/map.ts`).href);
const { places, links } = notesMap();
const once = [...new Set(links.map(([a, b]) => `${a} ${b}`))].map((s) => s.split(" ").map(Number));
console.log(JSON.stringify({ taken: process.argv[3] ?? "", notes: places.map((p) => [p.url, p.title]), links: once }));
