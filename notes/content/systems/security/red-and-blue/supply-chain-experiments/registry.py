"""Ask the npm registry about every package in this site's lockfile.

Public metadata only: when each locked version was published, how many
accounts may publish the package, and whether the version carries a
build provenance statement. Account names are counted and thrown away.
Writes registry.json. Takes about a minute and needs the network.
"""
import datetime as dt
import hashlib
import json
import pathlib
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).parent
LOCK = HERE.parents[4] / "package-lock.json"


def locked():
    packages = json.loads(LOCK.read_text())["packages"]
    return sorted({(path.split("node_modules/")[-1], entry["version"])
                   for path, entry in packages.items() if path})


def ask(name):
    url = "https://registry.npmjs.org/" + urllib.parse.quote(name, safe="@")
    with urllib.request.urlopen(url, timeout=60) as answer:
        about = json.load(answer)
    keep = {v: "provenance" in about["versions"][v]["dist"].get("attestations", {})
            for n, v in WANTED if n == name}
    return name, {
        "accounts": sorted(m["name"] for m in about["maintainers"]),
        "versions": {v: {"published": about["time"][v], "provenance": p}
                     for v, p in keep.items()}}


WANTED = locked()

if __name__ == "__main__":
    names = sorted({name for name, _ in WANTED})
    with ThreadPoolExecutor(8) as pool:
        answers = dict(pool.map(ask, names))
    everyone = {a for about in answers.values() for a in about["accounts"]}
    for about in answers.values():
        about["accounts"] = len(about["accounts"])
    out = {"asked": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
           "lockfile_sha256": hashlib.sha256(LOCK.read_bytes()).hexdigest(),
           "distinct_accounts": len(everyone), "packages": answers}
    (HERE / "registry.json").write_text(json.dumps(out, indent=0) + "\n")
    print(len(names), "packages,", len(everyone), "accounts")
