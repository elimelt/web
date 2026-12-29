import rss from "@astrojs/rss";
import { ORIGIN, corpus } from "#site/corpus.ts";
import { NAME, url } from "#site/site.ts";

// The 20 newest notes. Dates are the notes' own, so a rebuild announces nothing.
export const GET = () => {
  const notes = corpus().notes.filter((n) => n.slug && !n.slug.endsWith("/")).sort((a, b) => (a.front.date === b.front.date ? (a.slug < b.slug ? -1 : 1) : a.front.date < b.front.date ? 1 : -1));
  return rss({
    title: NAME,
    description: "New notes on algorithms, machine learning, systems, software, hardware and mathematics.",
    site: ORIGIN,
    trailingSlash: false,
    items: notes.slice(0, 20).map((n) => ({ title: n.front.title, description: n.front.description, link: url(n), pubDate: new Date(n.front.date) })),
  });
};
