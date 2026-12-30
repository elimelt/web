import { ORIGIN, hiddenFolder, listed, newest } from "#site/corpus.ts";
import { folders, tags } from "#site/site.ts";

// Each page's date is that of its content: a note's own, a listing's newest note.
export const GET = () => {
  const notes = listed();
  const last = (list: typeof notes) => list.map(newest).sort().at(-1);
  const pages = new Map<string, string | undefined>();
  for (const f of folders()) if (!hiddenFolder(f)) pages.set(`/${f}`, last(notes.filter((n) => n.slug.startsWith(f))));
  for (const n of notes) if (n.slug && !n.slug.endsWith("/")) pages.set(`/${n.slug}`, newest(n));
  pages.set("/", last(notes));
  pages.set("/tags/", last(notes));
  for (const [t, list] of tags()) pages.set(`/tags/${t}`, last(list));
  const xml = [...pages].map(([p, d]) => `<url><loc>${ORIGIN}${encodeURI(p)}</loc>${d ? `<lastmod>${d}</lastmod>` : ""}</url>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>\n`, { headers: { "content-type": "application/xml" } });
};
