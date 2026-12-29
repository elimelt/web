// The same day of views, decided by http-cache-semantics, the library behind
// the caches of npm and got. The page's own rules are tested against it.
//   node freshness_reference.mjs <path to http-cache-semantics> > freshness.json
// Left out, because the library departs from RFC 9111 there: must-revalidate
// (it asks even while the copy is fresh), names in capitals (it ignores them)
// and a directive given twice (it takes the last). The test has those by hand.
import { createRequire } from "node:module";
import path from "node:path";
const at = path.resolve(process.argv[2]);
const CachePolicy = createRequire(import.meta.url)(at);
const { version } = createRequire(import.meta.url)(path.join(at, "package.json"));

const OPEN = 480, LAST_CHANGE = OPEN - 14400;
const VIEWS = [480, 505, 545, 575, 632, 680, 706, 735, 762, 800, 850, 905, 990, 1080, 1170];
const ZERO = Date.UTC(2026, 11, 14);
const clock = (m) => ZERO + m * 60000;
let now = 0;
class Policy extends CachePolicy {
  now() { return now; }
}
const request = { url: "/menu", method: "GET", headers: { host: "cafe.example" } };

function day(field, change) {
  let kept = null;
  return VIEWS.map((m) => {
    now = clock(m);
    const v = m >= change ? 2 : 1;
    if (kept && kept.policy.satisfiesWithoutRevalidation(request)) return ["copy", kept.v];
    const headers = { date: new Date(now).toUTCString(), etag: `"v${v}"`, "last-modified": new Date(clock(v === 2 ? change : LAST_CHANGE)).toUTCString() };
    if (field) headers["cache-control"] = field;
    let how = "sent", policy;
    if (kept) {
      const asked = kept.policy.revalidationHeaders(request);
      const same = asked["if-none-match"] === headers.etag;
      const r = kept.policy.revalidatedPolicy({ ...request, headers: asked }, { status: same ? 304 : 200, headers });
      policy = r.policy;
      how = r.modified ? "sent" : "checked";
    } else policy = new Policy(request, { status: 200, headers }, { shared: false });
    kept = policy.storable() ? { policy, v } : null;
    return [how, v];
  });
}

const FIELDS = ["", "max-age=60", "max-age=600", "max-age=3600", "max-age=7200", "max-age=86400", "max-age=31536000", "max-age=0", "no-cache", "no-store",
  "no-cache, max-age=3600", "no-store, max-age=3600", "private, max-age=1800", "public, max-age=1800", "s-maxage=60, max-age=5400",
  "public", "max-age=soon", "max-age = 600", "shiny"];
const out = [];
for (const field of FIELDS) for (const change of [481, 540, 633, 720, 735, 800, 1079, 1200]) out.push({ field, change, views: day(field, change) });
console.log(JSON.stringify({ library: `http-cache-semantics ${version}`, days: out }));
