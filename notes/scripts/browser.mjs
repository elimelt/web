// A browser, and the built site served the way Cloudflare Pages serves it.
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(import.meta.dirname, "../public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".wasm": "application/wasm", ".ico": "image/x-icon" };

export async function serve() {
  const server = createServer((req, res) => {
    const p = decodeURIComponent(req.url.split("?")[0]);
    const file = [p, `${p}.html`, `${p}/index.html`].map((f) => path.join(root, f)).find((f) => existsSync(f) && statSync(f).isFile());
    if (!file) return res.writeHead(404).end();
    res.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
    createReadStream(file).pipe(res);
  }).listen(0);
  await new Promise((r) => server.once("listening", r));
  return { base: `http://localhost:${server.address().port}`, close: () => server.close() };
}

export async function launch() {
  let executablePath = process.env.CHROMIUM;
  let args = ["--no-sandbox"];
  if (!executablePath) {
    const { default: packed } = await import("@sparticuz/chromium").catch(() => {
      console.error("No browser: run  npm i --no-save @sparticuz/chromium  or set CHROMIUM=/path/to/chrome");
      process.exit(1);
    });
    executablePath = await packed.executablePath();
    args = packed.args.filter((a) => !a.startsWith("--headless") && a !== "--single-process");
  }
  return chromium.launch({ executablePath, args });
}
