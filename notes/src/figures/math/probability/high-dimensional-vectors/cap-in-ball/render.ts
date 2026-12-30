// The cone of points within an angle θ of the arrow, inside the ball of radius 1,
// and the ball of radius sin θ around the point cos θ along the arrow, which holds it.

export const THETA = 58;
const R = 150;
const a = (THETA * Math.PI) / 180;
export const cos = Math.cos(a);
export const sin = Math.sin(a);
const n = (x: number) => (x * R).toFixed(1);

export function render(): string {
  const rim = `${n(cos)} ${n(-sin)}`;
  const label = (x: number, y: number, text: string, anchor = "middle") => `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}">${text}</text>`;
  return `<svg viewBox="-156 -156 368 312" role="img" aria-label="A ball of radius 1 with the cone of all points within the angle theta of an arrow. A smaller ball of radius sine theta, centered on the arrow at cosine theta, contains the whole cone.">
<circle class="cb-ball" fill="none" stroke="currentColor" r="${R}"/>
<path class="cb-cone" fill="currentColor" fill-opacity="0.2" stroke="currentColor" d="M0 0L${rim}A${R} ${R} 0 0 1 ${n(cos)} ${n(sin)}Z"/>
<circle class="cb-small" fill="none" stroke="currentColor" stroke-dasharray="6 5" cx="${n(cos)}" r="${n(sin)}"/>
<path class="cb-arrow" fill="none" stroke="currentColor" stroke-width="2.5" d="M0 0H${R}m-10 -6l10 6l-10 6"/>
<path class="cb-radius" fill="none" stroke="currentColor" d="M${n(cos)} 0V${n(-sin)}"/>
<path class="cb-radius" fill="none" stroke="currentColor" d="M${n(0.17)} 0A${n(0.17)} ${n(0.17)} 0 0 0 ${n(0.17 * cos)} ${n(-0.17 * sin)}"/>
<circle class="cb-dot" r="3"/><circle class="cb-dot" cx="${n(cos)}" r="3"/>
${label(0.27, -0.1, "θ")}${label(0.17, -0.5, "1")}${label(cos + 0.04, -0.42, "sin θ", "start")}${label(cos / 2, 0.14, "cos θ")}
</svg>`;
}
