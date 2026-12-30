"""Which releases of axios around March 2026 carried a build statement?

Asks the npm registry's public record. The two bad versions were taken
down; the record keeps the times at which they were published.
"""
import datetime as dt
import json
import urllib.request

with urllib.request.urlopen("https://registry.npmjs.org/axios") as answer:
    about = json.load(answer)
print("asked", dt.datetime.now(dt.UTC).isoformat(timespec="minutes"))
for v in ["1.13.6", "1.14.0", "1.14.1", "1.15.0", "0.30.2", "0.30.3", "0.30.4"]:
    release = about["versions"].get(v)
    said = ("taken down" if release is None else "statement"
            if "provenance" in release["dist"].get("attestations", {})
            else "no statement")
    print(f"{v:<8}{about['time'][v][:16]}  {said}")
