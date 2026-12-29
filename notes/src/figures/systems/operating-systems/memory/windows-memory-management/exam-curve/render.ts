// A still plot: the times printed in the exam, and the same loop run again.
import exam from "./exam2013.json" with { type: "json" };
import again from "./curve.json" with { type: "json" };

const TOP = 24;
const LAST = exam.length - 1;
const x = (e: number) => (e / LAST) * 100;
const y = (s: number) => 100 - (s / TOP) * 100;
const line = (cls: string, v: number[]) => `<polyline class="${cls}" points="${v.map((s, e) => `${x(e).toFixed(2)},${y(s).toFixed(2)}`).join(" ")}"/>`;
const label = (cls: string, e: number, s: number, text: string) => `<span class="ec-label ${cls}" style="left:${x(e).toFixed(1)}%;top:${y(s).toFixed(1)}%">${text}</span>`;

export function render(): string {
  const grid = [0, 5, 10, 15, 20].map((s) => `<span class="ec-tick" style="top:${y(s)}%">${s}${s === 20 ? " s" : ""}</span>`).join("");
  const rules = [5, 10, 15, 20].map((s) => `<line x1="0" x2="100" y1="${y(s)}" y2="${y(s)}"/>`).join("");
  const exps = [0, 4, 8, 12, 16, 20, 24].map((e) => `<span style="left:${x(e)}%">2<sup>${e}</sup></span>`).join("");
  return `<p class="ec-title">Seconds to write all 2<sup>28</sup> elements once</p>
<div class="ec-plot" role="img" aria-label="Exam, 2013: 1.92 s at stride 1, 1.56 s at stride 2, 16 s at 32, 12 s at 512, 22 s at 16384 and 32768, 3.8 s at 2 to the 24, 1.2 s at 2 to the 26. Run again in 2026 the curve has the same outline and is lower.">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${rules}${line("ec-huge", again["2m"])}${line("ec-small", again["4k"])}${line("ec-exam", exam)}</svg>${grid}
${label("ec-exam", 17.2, 22.9, "the exam, 2013")}${label("ec-huge", 14.5, again["2m"][14] + 2.6, "2026, 2 MiB pages")}${label("ec-small", 5.6, 2.4, "2026, 4 KiB pages")}
</div><div class="ec-axis">${exps}</div><p class="ec-below">stride, in elements of 4 bytes</p>`;
}
