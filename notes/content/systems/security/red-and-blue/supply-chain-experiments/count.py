"""What this site's lockfile holds. Reads the lockfile and registry.json."""
import hashlib
import json
import pathlib

HERE = pathlib.Path(__file__).parent
NOTES = HERE.parents[4]

registry = json.loads((HERE / "registry.json").read_text())
raw = (NOTES / "package-lock.json").read_bytes()
if hashlib.sha256(raw).hexdigest() != registry["lockfile_sha256"]:
    raise SystemExit("The lockfile has changed since registry.json was made.")
lock = {path: entry for path, entry in json.loads(raw)["packages"].items()
        if path}
chosen = json.loads((NOTES / "package.json").read_text())["devDependencies"]
packages = registry["packages"]
versions = [(name, v, about) for name, p in packages.items()
            for v, about in p["versions"].items()]

scripts = [path.split("node_modules/")[-1] for path, e in lock.items()
           if e.get("hasInstallScript")]
print("registry asked at          ", registry["asked"])
print("chosen in package.json     ", len(chosen))
print("packages in the lockfile   ", len(packages))
print("versions of them           ", len(versions))
print("accounts that may publish  ", registry["distinct_accounts"])
print("packages with one account  ",
      sum(p["accounts"] == 1 for p in packages.values()))
print("run a script when installed", len(scripts), ", ".join(scripts))
print("with a build statement     ",
      sum(a["provenance"] for *_, a in versions))
