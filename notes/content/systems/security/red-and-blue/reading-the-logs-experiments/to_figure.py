"""Copies the four recorded logs into the figure's data file, without the date that all lines share."""
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE.parents[4] / "src/figures/systems/security/red-and-blue/reading-the-logs/evening/data.ts"
text = "// The recorded logs, written by reading-the-logs-experiments/to_figure.py. Every line is of 2026-11-19, in UTC.\n"
for name in ("login", "web", "files", "proxy"):
    lines = (HERE / "evening" / f"{name}.txt").read_text().replace("2026-11-19T", "").replace("Z ", " ")
    text += f"export const {name} = `\n{lines}`;\n"
OUT.write_text(text)
