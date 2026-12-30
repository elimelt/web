import { listed, tagSlug } from "#site/corpus.ts";
import { hue, shortName, trail } from "#site/site.ts";

// What the search box answers from at once: [address, title, where it lies, description, other words for it, colours].
export const GET = () => {
  const rows = listed().filter((n) => n.slug).map((n) => {
    const { light, dark } = hue(`/${n.slug}`);
    const own = n.slug.replace(/\/$/, "").split("/").at(-1)!;
    const other = [own.replace(/^\d+-/, ""), ...(n.front.tags ?? []).map((t) => tagSlug(String(t)))].join(" ").replace(/-/g, " ").toLowerCase();
    return [`/${n.slug}`, n.front.title, trail(n.slug).map((t) => shortName(t.url)).join(" / "), n.front.description, other, light, dark];
  });
  return new Response(JSON.stringify(rows), { headers: { "content-type": "application/json" } });
};
