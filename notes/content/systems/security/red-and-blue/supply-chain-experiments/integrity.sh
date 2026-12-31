#!/usr/bin/env bash
# Which changes does the check in npm ci cover? Installs ms 2.1.3 from this site's lock file entry,
# then with the entry changed. "Other file" is the archive of ms 2.1.2, an
# earlier release of the same package, served by the registry itself.
# usage: bash integrity.sh > integrity.txt    (needs the network, the refused install takes about two minutes)
set -u
npm=12.2.3
lock=$(cd "$(dirname "$0")/../../../../.." && pwd)/package-lock.json

try() {   # title, JavaScript that changes the entry `e`; `old` is the dist record of 2.1.2
  cd "$(mktemp -d)" || exit 1
  curl -s https://registry.npmjs.org/ms/2.1.2 > old.json
  node -e '
    const fs = require("fs"), read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
    const e = read(process.argv[1]).packages["node_modules/ms"], old = read("old.json").dist;
    delete e.dev;
    eval(process.argv[2]);
    const root = { name: "try", version: "1.0.0", dependencies: { ms: "2.1.3" } };
    const save = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2));
    save("package.json", root);
    save("package-lock.json", { ...root, lockfileVersion: 3, packages: { "": root, "node_modules/ms": e } });
  ' "$lock" "$2"
  echo "== $1"
  npx -y "npm@$npm" ci --cache "$(mktemp -d)" --no-audit --no-fund 2>&1 | grep '^npm error [cs]'
  if [ -e node_modules/ms ]; then echo "installed ms $(node -p 'require("ms/package.json").version')"
  else echo "installed nothing"; fi
}

echo "npm $npm, entry for ms 2.1.3"
try "unchanged" ''
try "resolved: other file" 'e.resolved = old.tarball'
try "resolved: other file, integrity removed" 'e.resolved = old.tarball; delete e.integrity'
try "resolved: other file, integrity: its hash" 'e.resolved = old.tarball; e.integrity = old.integrity'
