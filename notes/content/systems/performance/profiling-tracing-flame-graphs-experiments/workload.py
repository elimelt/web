"""Workload: render every .md file under a directory to HTML with Python-Markdown.

    python workload.py CORPUS_DIR [REPEATS]

Prints one line: files, bytes, repeats, seconds (wall, time.perf_counter).
"""
import pathlib
import sys
import time

import markdown

EXTENSIONS = ["tables", "fenced_code", "toc", "footnotes"]


def load(root):
    paths = sorted(pathlib.Path(root).rglob("*.md"))
    return [p.read_text(encoding="utf-8") for p in paths]


def render_all(docs):
    md = markdown.Markdown(extensions=EXTENSIONS)
    out = 0
    for text in docs:
        out += len(md.reset().convert(text))
    return out


def main():
    docs = load(sys.argv[1])
    repeats = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    t0 = time.perf_counter()
    for _ in range(repeats):
        render_all(docs)
    dt = time.perf_counter() - t0
    print(f"files={len(docs)} bytes={sum(len(d.encode()) for d in docs)} repeats={repeats} seconds={dt:.4f}")


if __name__ == "__main__":
    main()
