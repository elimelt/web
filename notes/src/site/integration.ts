// Serves what lies beside the notes: scripts, data and pictures in content/,
// and the pre-2026 site under /docs. Astro only knows one public folder.
import { cpSync, createReadStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { CONTENT, ROOT, corpus, fileUrl } from "./corpus.ts";
import { problems } from "./markdown.ts";
import { folders } from "./site.ts";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".pdf": "application/pdf", ".json": "application/json", ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };

export default (): AstroIntegration => ({
  name: "notes-files",
  hooks: {
    "astro:server:setup": ({ server }) => {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
        const rel = corpus(true).files.find((f) => fileUrl(f) === url);
        if (!rel) return next();
        const file = path.join(CONTENT, rel);
        res.setHeader("content-type", TYPES[path.extname(rel).toLowerCase()] ?? "text/plain; charset=utf-8");
        res.setHeader("content-length", statSync(file).size);
        createReadStream(file).pipe(res);
      });
    },
    "astro:build:done": ({ dir, logger }) => {
      if (problems.length && process.env.NOTES_LINKS !== "warn") throw new Error(`${problems.length} mistake(s) in the notes:\n${problems.join("\n")}`);
      const out = fileURLToPath(dir);
      const { files } = corpus();
      // Astro writes the page of folder a as a.html; its address is /a/.
      for (const folder of [...folders(), "tags/", "graph/", "edit/"]) {
        const from = path.join(out, `${folder.slice(0, -1)}.html`);
        if (existsSync(from)) {
          mkdirSync(path.join(out, folder), { recursive: true });
          renameSync(from, path.join(out, folder, "index.html"));
        }
      }
      for (const rel of files) {
        const to = path.join(out, fileUrl(rel));
        // An index.html lying in content/ gives way to its folder's page.
        if (existsSync(to)) continue;
        mkdirSync(path.dirname(to), { recursive: true });
        cpSync(path.join(CONTENT, rel), to);
      }
      if (existsSync(path.join(ROOT, "docs"))) cpSync(path.join(ROOT, "docs"), path.join(out, "docs"), { recursive: true });
      logger.info(`copied ${files.length} files from content/`);
    },
  },
});
