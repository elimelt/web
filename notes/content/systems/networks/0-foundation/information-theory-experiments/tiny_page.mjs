// A page too short to repeat itself, in formats that know different things beforehand.
//   node tiny_page.mjs > tiny_page.json
import zlib from "node:zlib";

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lost scissors</title>
<link rel="stylesheet" type="text/css" href="/style.css">
</head>
<body>
<p>The good scissors are not in the drawer.</p>
</body>
</html>
`;
const { node, zlib: z, brotli, zstd } = process.versions;
console.log(JSON.stringify({
  versions: { node, zlib: z, brotli, zstd },
  bytes: {
    page: page.length,
    deflate: zlib.deflateRawSync(page, { level: 9 }).length,
    gzip: zlib.gzipSync(page, { level: 9 }).length,
    zstd: zlib.zstdCompressSync(page, { params: { [zlib.constants.ZSTD_c_compressionLevel]: 19 } }).length,
    brotli: zlib.brotliCompressSync(page).length,
  },
}));
