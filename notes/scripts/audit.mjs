// Opens every page of the built site at phone and desktop width and lists what
// a browser finds wrong: errors, missing files, pages that scroll sideways.
//   node scripts/audit.mjs [path-prefix] [--dark]
import { corpus } from "../src/site/corpus.ts";
import { folders } from "../src/site/site.ts";
import { launch, serve } from "./browser.mjs";

const under = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "";
const pages = [...new Set([...corpus().notes.map((n) => `/${n.slug}`), ...folders().map((f) => `/${f}`), "/tags/", "/graph/"])].filter((p) => p.startsWith(`/${under}`));
const { base, close } = await serve();
const browser = await launch();
const found = [];
const queue = pages.flatMap((p) => [390, 1360].map((w) => [p, w]));
const total = queue.length;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let job; (job = queue.shift()); ) {
      const [address, width] = job;
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: process.argv.includes("--dark") ? "dark" : "light", reducedMotion: "reduce" });
      const bad = new Set();
      page.on("pageerror", (e) => bad.add(`error: ${e.message.split("\n")[0]}`));
      page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load") && bad.add(`console: ${m.text().split("\n")[0].slice(0, 200)}`));
      page.on("response", (r) => r.status() >= 400 && bad.add(`${r.status()}: ${r.url().replace(base, "")}`));
      try {
        await page.goto(base + address, { waitUntil: "load", timeout: 30000 });
        // Tall enough that everything waiting to be near the screen runs.
        await page.setViewportSize({ width, height: 6000 });
        await page.waitForTimeout(350);
        const wide = await page.evaluate(() => {
          const over = document.documentElement.scrollWidth - innerWidth;
          if (over <= 0) return null;
          const el = [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest("pre, table, .katex-display, svg *, math"));
          const deepest = el.at(-1);
          const host = deepest?.closest("[data-legacy], .figure, p, li, article > *");
          return `scrolls sideways by ${over}px (${host?.dataset?.legacy ?? host?.localName ?? "?"}: ${(deepest?.textContent ?? "").trim().slice(0, 50)})`;
        });
        if (wide) bad.add(wide);
      } catch (e) {
        bad.add(`did not load: ${e.message.split("\n")[0]}`);
      }
      await page.close();
      for (const b of bad) found.push(`${address} at ${width}: ${b}`);
    }
  }),
);
await browser.close();
close();
console.log(found.sort().join("\n"));
console.log(`${total} views, ${found.length} problem(s)`);
process.exit(found.length ? 1 : 0);
