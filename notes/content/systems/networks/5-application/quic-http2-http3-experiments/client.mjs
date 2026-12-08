// Client for the loss experiment. Fetches `objects` objects of `size` bytes at
// once, either as streams of one HTTP/2 connection (Node's http2 module,
// prior knowledge) or one object per HTTP/1.1 connection over `objects`
// connections (raw sockets, so every connection is open before the clock
// starts). Connections are set up before t0, so only the transfer is timed.
//
//   node client.mjs --host 10.30.0.2 --mode h2 --objects 6 --size 131072
//   node client.mjs --host 10.30.0.2 --mode h2i --objects 6 --size 131072
//   node client.mjs --host 10.30.0.2 --mode h1 --objects 6 --size 131072
//
// Prints one JSON line: t0_ns (CLOCK_MONOTONIC, the clock linkem logs drops
// with) and, per object, every chunk the application received as
// [ms since t0, bytes], and the client's local TCP ports (one per object for
// h1, in object order). process.hrtime is libuv's uv_hrtime, CLOCK_MONOTONIC.
import http2 from "node:http2";
import net from "node:net";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (i % 2 === 0 ? [...acc, [v.replace(/^--/, ""), a[i + 1]]] : acc), []),
);
const host = args.host ?? "10.30.0.2";
const mode = args.mode ?? "h2";
const objects = Number(args.objects ?? 6);
const size = Number(args.size ?? 131072);
const now = () => process.hrtime.bigint();
const WINDOW = 16 << 20;

function finish(t0, recs, ports) {
  const ms = (t) => Number(t - t0) / 1e6;
  const out = recs.map((r) => ({
    obj: r.obj,
    bytes: r.bytes,
    end: ms(r.end),
    chunks: r.chunks.map(([t, b]) => [Math.round(ms(t) * 1000) / 1000, b]),
  }));
  console.log(JSON.stringify({ mode, objects, size, t0_ns: t0.toString(), ports, recs: out }));
}

async function runH2() {
  const session = http2.connect(`http://${host}:8081`, { settings: { initialWindowSize: WINDOW } });
  await new Promise((res, rej) => {
    session.once("remoteSettings", res);
    session.once("error", rej);
  });
  session.setLocalWindowSize(WINDOW);
  // One round trip on the open connection, so both ends' settings and window
  // updates are applied before the timed transfer.
  await new Promise((res) => session.ping(res));
  const t0 = now();
  const recs = await Promise.all(
    Array.from({ length: objects }, (_, obj) =>
      new Promise((res, rej) => {
        const r = { obj, bytes: 0, end: 0n, chunks: [] };
        // h2i asks for incremental delivery (RFC 9218 priority "i"), so the
        // server interleaves the responses; plain h2 leaves the default,
        // urgency 3 and non-incremental, under which they are sent in turn.
        const head = { ":path": `/obj/${obj}` };
        if (mode === "h2i") head.priority = "u=3, i";
        const req = session.request(head);
        req.on("data", (c) => {
          r.chunks.push([now(), c.length]);
          r.bytes += c.length;
        });
        req.on("end", () => {
          r.end = now();
          res(r);
        });
        req.on("error", rej);
        req.end();
      }),
    ),
  );
  finish(t0, recs, [session.socket.localPort]);
  session.close();
}

async function runH1() {
  const socks = await Promise.all(
    Array.from({ length: objects }, () =>
      new Promise((res, rej) => {
        const s = net.connect({ host, port: 8080 }, () => res(s));
        s.on("error", rej);
      }),
    ),
  );
  const ports = socks.map((s) => s.localPort);
  const t0 = now();
  const recs = await Promise.all(
    socks.map(
      (s, obj) =>
        new Promise((res) => {
          const r = { obj, bytes: 0, end: 0n, chunks: [] };
          let head = Buffer.alloc(0);
          let inBody = false;
          s.on("data", (c) => {
            const t = now();
            if (!inBody) {
              head = Buffer.concat([head, c]);
              const i = head.indexOf("\r\n\r\n");
              if (i < 0) return;
              inBody = true;
              c = head.subarray(i + 4);
              if (c.length === 0) return;
            }
            r.chunks.push([t, c.length]);
            r.bytes += c.length;
            if (r.bytes >= size) {
              r.end = t;
              s.destroy();
              res(r);
            }
          });
          s.write(`GET /obj/${obj} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
        }),
    ),
  );
  finish(t0, recs, ports);
}

await (mode.startsWith("h2") ? runH2() : runH1());
