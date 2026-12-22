// Checks the RoPE offset figure against independent references:
// - rope-offset.gen.py, a line-for-line NumPy transcription of Hugging Face's
//   Llama rotary code (inv_freq, cos/sin, rotate_half, apply_rotary_pos_emb),
//   for rotated vectors and scores at random positions;
// - the closed form of the score as a sum over pairs of
//   |q_i||k_i| cos(phi_q - phi_k + (m - n) theta_i);
// - the property the figure demonstrates: the score is the same for every
//   (m + d, n + d), and each dial's relative angle is unchanged.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "rope-offset.fixture.json"), "utf8"));
const m = await load("components/rope-offset/model.ts");
const view = await load("components/rope-offset/render.ts");
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test("inverse frequencies match Hugging Face's", () => {
  fixture.inv_freq.forEach((f, i) => close(m.THETA[i], f, 1e-14, `theta ${i}`));
});

test("rotated vectors and scores match Hugging Face's apply_rotary_pos_emb", () => {
  for (const c of fixture.cases) {
    const qr = m.rotate(c.q, c.m);
    const kr = m.rotate(c.k, c.n);
    qr.forEach((v, i) => close(v, c.q_rot[i], 1e-9, `q[${i}] at ${c.m}`));
    kr.forEach((v, i) => close(v, c.k_rot[i], 1e-9, `k[${i}] at ${c.n}`));
    close(m.score(c.q, c.k, c.m, c.n), c.score, 1e-9, "score");
    const terms = m.dials(c.q, c.k, c.m, c.n).reduce((a, d) => a + d.term, 0);
    close(terms, c.score, 1e-9, "sum of dial terms");
  }
});

test("the score equals the closed form in the offset", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { q, k } = m.vectors(seed, seed % 2 === 0);
    const mm = (seed * 37) % 256;
    const nn = (seed * 91) % 256;
    let s = 0;
    for (let i = 0; i < m.HALF; i++) {
      const pq = Math.atan2(q[i + m.HALF], q[i]);
      const pk = Math.atan2(k[i + m.HALF], k[i]);
      s += Math.hypot(q[i], q[i + m.HALF]) * Math.hypot(k[i], k[i + m.HALF]) * Math.cos(pq - pk + (mm - nn) * m.THETA[i]);
    }
    close(m.score(q, k, mm, nn), s, 1e-10, `seed ${seed}`);
  }
});

test("the score and every dial's relative angle depend only on m - n", () => {
  const rel = (d) => Math.atan2(d.q[0] * d.k[1] - d.q[1] * d.k[0], d.q[0] * d.k[0] + d.q[1] * d.k[1]);
  for (let seed = 1; seed <= 30; seed++) {
    const { q, k } = m.vectors(seed, false);
    const a = (seed * 13) % 200;
    const b = (seed * 29) % 200;
    const base = m.dials(q, k, a, b);
    for (const d of [1, 5, 17, 55]) {
      const moved = m.dials(q, k, a + d, b + d);
      moved.forEach((x, i) => {
        close(x.term, base[i].term, 1e-9, `term ${i}`);
        const diff = Math.abs(rel(x) - rel(base[i]));
        assert.ok(Math.min(diff, 2 * Math.PI - diff) < 1e-9, `angle ${i}`);
      });
      close(m.score(q, k, a + d, b + d), m.score(q, k, a, b), 1e-9, `shift ${d}`);
    }
    // Changing the offset does change it.
    assert.ok(Math.abs(m.score(q, k, a + 3, b) - m.score(q, k, a, b)) > 1e-6);
  }
});

test("with key equal to query, offset zero gives the squared norm", () => {
  const { q, k } = m.vectors(7, true);
  close(m.score(q, k, 40, 40), m.dot(q, q), 1e-12, "|q|^2");
});

test("render returns the finished figure with controls disabled", () => {
  const html = view.render();
  assert.match(html, /^<figure class="rope"/);
  for (const b of html.match(/<(button|input)[^>]*>/g)) assert.match(b, /disabled/);
  assert.equal((html.match(/class="rope-cell"/g) || []).length, m.HALF);
  assert.equal((html.match(/role="slider"/g) || []).length, 4);
  for (const s of html.match(/<g class="rope-marker[^>]*>/g)) assert.match(s, /tabindex="-1"/);
  const { q, k } = m.vectors(7, true);
  assert.ok(html.includes(m.score(q, k, 12, 4).toFixed(3)));
});
