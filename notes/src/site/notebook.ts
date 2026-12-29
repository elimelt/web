// A Jupyter notebook as part of a note: its text, code and recorded output,
// folded under the words of the link that names it.
import { readFileSync } from "node:fs";
import path from "node:path";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { CONTENT, corpus, fileUrl } from "./corpus.ts";

type Node = { type: string; children?: Node[]; [key: string]: unknown };
type Output = { output_type: string; text?: string | string[]; data?: Record<string, string | string[]>; ename?: string; evalue?: string };
type Cell = { cell_type: string; source: string | string[]; outputs?: Output[] };

const joined = (s: string | string[] | undefined): string => (Array.isArray(s) ? s.join("") : (s ?? ""));
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

function output(o: Output): Node[] {
  const image = o.data?.["image/png"];
  if (image) {
    return [{ type: "paragraph", data: { hName: "p", hChildren: [{ type: "element", tagName: "img", properties: { src: `data:image/png;base64,${joined(image).replace(/\s/g, "")}`, alt: "Plot from the notebook", loading: "lazy" }, children: [] }] }, children: [] }];
  }
  const text = joined(o.text ?? o.data?.["text/plain"]).trimEnd();
  return text ? [{ type: "code", lang: "text", value: text }] : [];
}

export function notebook(url: string, words: Node[]): Node {
  const rel = corpus().files.find((f) => fileUrl(f) === url)!;
  const { cells } = JSON.parse(readFileSync(path.join(CONTENT, rel), "utf8")) as { cells: Cell[] };
  const body = cells.flatMap((cell, i): Node[] => {
    let source = joined(cell.source);
    if (cell.cell_type === "markdown") {
      // The notebooks escape their backslashes twice.
      source = source.replaceAll("\\\\", "\\");
      if (i === 0) source = source.replace(/^---\n[\s\S]*?\n---\n*/, "");
      // Headings inside the fold stay below the note's own.
      return ((parser.parse(source) as unknown as Node).children ?? []).map((n) => (n.type === "heading" ? { ...n, type: "paragraph", data: { hProperties: { className: ["nb-heading"] } } } : n));
    }
    if (cell.cell_type !== "code" || !source.trim()) return [];
    return [{ type: "code", lang: "python", value: source.trimEnd() }, ...(cell.outputs ?? []).flatMap(output)];
  });
  return {
    type: "notebook",
    data: { hName: "details", hProperties: { className: ["notebook"] } },
    children: [
      { type: "paragraph", data: { hName: "summary" }, children: words },
      { type: "paragraph", children: [{ type: "link", url, children: [{ type: "text", value: "Open the notebook file" }] }] },
      ...body,
    ],
  };
}
