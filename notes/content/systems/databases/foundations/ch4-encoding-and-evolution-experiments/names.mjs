// What JSON's field names cost, before and after zstd: node names.mjs
// The stream is that of encoding-bench/bench_size.py: a 4-byte length, then the
// record, zstd level 3 over all of it. MessagePack's sizes with and without
// names are in encoding-bench/size.json. Node 22.24 (zstd 1.6.0) gives 2,165,109
// where the zstandard package used there gave 2,159,980.
import { readFileSync } from "node:fs";
import { constants, gunzipSync, zstdCompressSync } from "node:zlib";

const rows = gunzipSync(readFileSync(new URL("../encoding-bench/pypi_files.jsonl.gz", import.meta.url)))
  .toString().trim().split("\n").map((line) => {
    const r = JSON.parse(line);
    return { ...r, sha256: Buffer.from(r.sha256, "hex").toString("base64") };
  });
for (const [name, encode] of [["with names", (r) => r], ["values only", (r) => Object.values(r)]]) {
  const parts = rows.flatMap((r) => {
    const body = Buffer.from(JSON.stringify(encode(r)));
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    return [head, body];
  });
  const stream = Buffer.concat(parts);
  const zstd = zstdCompressSync(stream, { params: { [constants.ZSTD_c_compressionLevel]: 3 }, pledgedSrcSize: stream.length });
  console.log(name, stream.length, zstd.length);
}
