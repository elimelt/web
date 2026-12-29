// Pictures of a page, and what a browser finds wrong with it.
//   npm run shot -- ml/serving-systems/prefix-caching            the built page
//   npm run shot -- <address> --dev                              from `npm run dev`
//   ... --only phone,dark   --out /tmp/shots   --part "#cone"
// Needs a browser once: npm i --no-save @sparticuz/chromium
import { mkdirSync } from "node:fs";
import path from "node:path";
import { launch, serve } from "./browser.mjs";

const args = process.argv.slice(2);
const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const address = "/" + (args[0] ?? "").replace(/^\//, "");
const out = path.resolve(opt("out") ?? "/tmp/shots");
const only = opt("only")?.split(",");
mkdirSync(out, { recursive: true });

const site = args.includes("--dev") ? { base: "http://localhost:3002", close() {} } : await serve();
const { base } = site;
const browser = await launch();
const looks = { desktop: [1360, 900, "light"], dark: [1360, 900, "dark"], phone: [390, 844, "light"], "phone-dark": [390, 844, "dark"] };
let bad = 0;
await Promise.all(
  Object.entries(looks).filter(([name]) => !only || only.includes(name)).map(async ([name, [width, height, colorScheme]]) => {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme, deviceScaleFactor: width < 500 ? 1.5 : 1, hasTouch: width < 500, reducedMotion: "reduce" });
    const problems = [];
    page.on("pageerror", (e) => problems.push(`error: ${e.message}`));
    page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load") && problems.push(`console: ${m.text()}`));
    page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()}: ${r.url().replace(base, "")}`));
    page.on("requestfailed", (r) => problems.push(`failed: ${r.url()}`));
    await page.goto(base + address, { waitUntil: "networkidle" });
    // Scroll through once, so whatever waits to be near the screen has run.
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < tall; y += height) {
      await page.evaluate((to) => scrollTo(0, to), y);
      await page.waitForTimeout(60);
    }
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => {
      const over = document.documentElement.scrollWidth - innerWidth;
      if (over <= 0) return null;
      const el = [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest("pre, table, .katex-display, .scroll"));
      return `the page scrolls sideways by ${over}px: ${el.slice(0, 3).map((e) => `<${e.localName} class="${e.getAttribute("class") ?? ""}">`).join(" ")}`;
    });
    if (wide) problems.push(wide);
    const part = opt("part");
    const file = `${out}/${address.slice(1).replace(/\//g, "_") || "home"}.${name}`;
    let said = `${file}.png`;
    if (part) await page.locator(part).first().screenshot({ path: said });
    else {
      // In pieces a reviewer can read; one tall picture comes out scaled down, or wrong past 8,000 pixels.
      const end = await page.evaluate(() => document.documentElement.scrollHeight);
      const step = width < 500 ? 1500 : 1800;
      let n = 0;
      for (let y = 0; y < end; y += step) await page.screenshot({ path: `${file}.${++n}.png`, fullPage: true, clip: { x: 0, y, width, height: Math.min(step, end - y) } });
      said = `${file}.1.png to .${n}.png`;
    }
    console.log(`${said}${problems.length ? `\n  ${[...new Set(problems)].join("\n  ")}` : ""}`);
    bad += problems.length;
  }),
);
await browser.close();
site.close();
process.exit(bad ? 1 : 0);
