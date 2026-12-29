import { corpus, resolve } from "#site/corpus.ts";
import { linksOf } from "#site/site.ts";

// The graph page's nodes and links. A folder's index links to what it holds.
export const GET = () => {
  const { notes } = corpus();
  const id = (slug: string) => (slug === "" ? "index" : slug.endsWith("/") ? `${slug}index` : slug);
  const known = new Map(notes.map((n) => [`/${n.slug}`, id(n.slug)]));
  const out: Record<string, { title: string; links: string[]; tags: string[] }> = {};
  for (const n of notes) out[id(n.slug)] = { title: n.front.title, links: linksOf(n, resolve).flatMap((u) => known.get(u) ?? []), tags: [] };
  for (const n of notes) {
    if (!n.slug) continue;
    const parts = n.slug.replace(/\/$/, "").split("/").slice(0, -1);
    while (parts.length && !known.has(`/${parts.join("/")}/`)) parts.pop();
    const parent = parts.length ? known.get(`/${parts.join("/")}/`)! : "index";
    if (out[parent] && !out[parent].links.includes(id(n.slug))) out[parent].links.push(id(n.slug));
  }
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json" } });
};
