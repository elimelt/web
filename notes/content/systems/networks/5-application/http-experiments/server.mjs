// Origin server for the page-load experiment: Node's own http (HTTP/1.0 and
// HTTP/1.1) and http2 (cleartext HTTP/2 with prior knowledge) modules.
//
//   node server.mjs --host 10.20.0.2 --h1 8080 --h2 8081 --objects 30 --size 20480
//
// GET /index.html and GET /obj/<i> (0 <= i < objects) each return `size`
// bytes of incompressible data with a Content-Length, no compression and no
// caching headers. Prints {"ready": true} once both ports listen.
import http from "node:http";
import http2 from "node:http2";
import { randomBytes } from "node:crypto";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, v, i, a) => (i % 2 === 0 ? [...acc, [v.replace(/^--/, ""), a[i + 1]]] : acc), []),
);
const host = args.host ?? "127.0.0.1";
const objects = Number(args.objects ?? 30);
const size = Number(args.size ?? 20480);
const body = randomBytes(size);

function route(path) {
  if (path === "/index.html") return true;
  const m = /^\/obj\/(\d+)$/.exec(path);
  return m !== null && Number(m[1]) < objects;
}

const h1 = http.createServer((req, res) => {
  if (!route(req.url)) {
    res.writeHead(404, { "Content-Length": 0 });
    return res.end();
  }
  res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": size });
  res.end(body);
});
h1.keepAliveTimeout = 60_000;

const h2 = http2.createServer({ settings: { initialWindowSize: 6 << 20 } });
h2.on("stream", (stream, headers) => {
  const path = headers[":path"];
  if (!route(path)) {
    stream.respond({ ":status": 404, "content-length": 0 });
    return stream.end();
  }
  stream.respond({ ":status": 200, "content-type": "application/octet-stream", "content-length": size });
  stream.end(body);
});
h2.on("session", (s) => s.on("error", () => {}));

let listening = 0;
const ready = () => {
  if (++listening === 2) console.log(JSON.stringify({ ready: true, node: process.version, size, objects }));
};
h1.listen(Number(args.h1 ?? 8080), host, ready);
h2.listen(Number(args.h2 ?? 8081), host, ready);
process.on("SIGTERM", () => process.exit(0));
