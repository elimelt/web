import assert from "node:assert/strict";
import { test } from "node:test";
import { MOST, NETS, PART, alone, enough, rate, seconds, type Net } from "./model.ts";
import { START, render, say } from "./render.ts";

/** The same upload packet by packet: a window for each connection, one link that sends them in turn, a confirmation one trip later. */
function packets(net: Net, n: number, size = 0.05): number {
  const each = Math.round(net.window / size);
  const queue = Array.from({ length: n * each }, () => 0); // times at which a packet may be sent, in order
  const until = 40 * net.trip + (4 * n * net.window) / net.link;
  let free = 0, sent = 0, from = 0, before = 0;
  for (let i = 0; free < until; i++) {
    free = Math.max(free, queue[i]) + size / net.link;
    queue.push(free + net.trip);
    if (free > until / 2) {
      if (!from) [from, before] = [free, sent];
      sent += size;
    }
  }
  return (sent - before) / (free - from);
}

test("the rate agrees with an upload sent packet by packet", () => {
  for (const net of Object.values(NETS))
    for (const n of [1, 2, 4, 5, 6, 20, 49, 50, 51, 60]) {
      const want = packets(net, n);
      assert.ok(Math.abs(rate(net, n) / want - 1) < 0.05, `${net.name}, ${n}: ${rate(net, n)} against ${want}`);
    }
});

test("the numbers in the text", () => {
  const { now, far, thin } = NETS;
  assert.deepEqual([now, far, thin].map(enough), [5, 50, 1]);
  assert.equal(alone(now), 20);
  assert.equal(seconds(now, 1), 0.4);
  assert.equal(rate(now, 20), rate(now, 5));
  assert.equal(seconds(now, 20), 1.6);
  assert.equal(rate(far, 20), 40);
  assert.equal(seconds(far, 1), 4);
  assert.equal(seconds(thin, 20), 16);
});

test("the smallest number that fills the link is the one marked, and Little's law holds", () => {
  for (const net of Object.values(NETS)) {
    const best = rate(net, MOST);
    let n = 1;
    while (rate(net, n) < best) n++;
    assert.equal(n, enough(net));
    for (n = 1; n <= MOST; n++) assert.ok(Math.abs((rate(net, n) * seconds(net, n)) / PART - n) < 1e-9);
  }
});

test("the markup starts where the text does", () => {
  const s = say(START.n, START.net);
  assert.equal(s.waiting, "15 parts");
  assert.equal(s.held, "20 parts, 160 MB");
  assert.equal(render().split('class="over"').length - 1, 15);
  assert.equal(say(1, "thin").waiting, "0 parts");
});
