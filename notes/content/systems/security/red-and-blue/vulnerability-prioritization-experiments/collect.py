"""Make published.csv, listed.csv and before.json from public files. Needs the network; takes about ten minutes.

Which CVE numbers were published in 2026: those with a score in the EPSS file of
29 December 2026 and none in that of 31 December 2025. From them a random sample
is drawn, and every one that is in CISA's list of known exploited vulnerabilities
is taken too. Severity and CISA's three answers come from the CVE records.
listed.csv has every entry added to the list in 2026 with the day it was published.

    python3 collect.py <folder for the downloads>
"""

import csv, gzip, json, pathlib, random, sys, time, urllib.error, urllib.request

HERE = pathlib.Path(__file__).parent
FIRST, LAST, SAMPLE, SEED = "2025-12-31", "2026-12-29", 1000, 312
RAW = "https://raw.githubusercontent.com"
KEV = f"{RAW}/cisagov/kev-data/main/known_exploited_vulnerabilities.json"
EPSS = RAW + "/empiricalsec/epss_scores/main/{year}/epss_scores-{day}.csv.gz"
CVE = RAW + "/CVEProject/cvelistV5/main/cves/{year}/{group}xxx/{cve}.json"


def get(url, path):
    if not path.exists():
        for wait in (0, 5, 20):
            time.sleep(wait)
            try:
                path.write_bytes(urllib.request.urlopen(url, timeout=60).read())
                break
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    path.write_bytes(b"")
                    break
            except OSError:
                pass
        else:
            raise SystemExit(f"could not load {url}")
    return path.read_bytes()


def scores(day, folder):
    text = gzip.decompress(get(EPSS.format(year=day[:4], day=day), folder / f"epss-{day}.csv.gz")).decode()
    return {r[0]: float(r[1]) for r in csv.reader(text.splitlines()) if r[0].startswith("CVE-")}


def record(cve, folder):
    _, year, number = cve.split("-")
    return json.loads(get(CVE.format(year=year, group=number[:-3], cve=cve), folder / f"{cve}.json") or "null")


def severity(containers):
    """The newest version's base score: the publisher's own if given, else one added later."""
    for c in containers:
        for key in ("cvssV4_0", "cvssV3_1", "cvssV3_0"):
            for m in c.get("metrics", []):
                if key in m:
                    return m[key]["baseScore"], key, m[key]["vectorString"]
    return "", "", ""


def cisa(containers):
    """CISA's answers: exploitation, can it be automated, how much control it gives."""
    for c in containers:
        for m in c.get("metrics", []):
            if m.get("other", {}).get("type") == "ssvc":
                options = {k: v for o in m["other"]["content"]["options"] for k, v in o.items()}
                return options.get("Exploitation", ""), options.get("Automatable", ""), options.get("Technical Impact", "")
    return "", "", ""


def main(folder):
    folder.mkdir(parents=True, exist_ok=True)
    kev = json.loads(get(KEV, folder / "kev.json"))
    listed = {v["cveID"]: v["dateAdded"] for v in kev["vulnerabilities"] if v["dateAdded"] <= LAST}
    old, new = scores(FIRST, folder), scores(LAST, folder)
    published = sorted(set(new) - set(old))
    drawn = set(random.Random(SEED).sample(published, SAMPLE))
    exploited = {c for c in published if c in listed}
    rows, missing = [], []
    for cve in sorted(drawn | exploited):
        r = record(cve, folder)
        if not r or r["cveMetadata"]["state"] != "PUBLISHED":
            missing.append(cve)
            continue
        cs = [r["containers"]["cna"], *r["containers"].get("adp", [])]
        rows.append([cve, r["cveMetadata"]["datePublished"][:10], int(cve in drawn), listed.get(cve, ""), *severity(cs), *cisa(cs), new[cve]])
    with open(HERE / "published.csv", "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow("cve published drawn listed score version vector exploitation automatable impact epss".split())
        w.writerows(rows)

    with open(HERE / "listed.csv", "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow("cve published listed due".split())
        for v in sorted(kev["vulnerabilities"], key=lambda v: (v["dateAdded"], v["cveID"])):
            if "2026-01-01" <= v["dateAdded"] <= LAST:
                r = record(v["cveID"], folder)
                w.writerow([v["cveID"], r["cveMetadata"].get("datePublished", "")[:10] if r else "", v["dateAdded"], v["dueDate"]])

    # A test of EPSS that can't look ahead: scores of 1 July, list entries of the half year after.
    then = scores("2026-07-01", folder)
    known = {c for c in then if listed.get(c, "9") <= "2026-07-01"}
    later = {c: d for c, d in listed.items() if d > "2026-07-01"}
    bars = {}
    for bar in (0.01, 0.05, 0.1, 0.5):
        over = {c for c, s in then.items() if s >= bar and c not in known}
        bars[bar] = {"over_the_bar": len(over), "of_them_listed_later": len(over & set(later))}
    before = {
        "catalog": kev["catalogVersion"], "entries": len(listed),
        "added_2026": sum(d[:4] == "2026" for d in listed.values()),
        "published_2026": len(published), "published_and_listed_2026": len(exploited), "records_missing": missing,
        "scored_1_july": len(then), "listed_by_1_july": len(known),
        "listed_later": len(later), "listed_later_and_scored_1_july": len(set(later) & set(then)), "bars": bars,
    }
    (HERE / "before.json").write_text(json.dumps(before, indent=1) + "\n")
    print(json.dumps(before, indent=1))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
