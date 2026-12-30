"""Search a repository, present and past, for given package versions.

Reads every npm lockfile as it is now, then every version of every
lockfile that the repository's history holds. A package installed under
another name is found by the name in its entry.

usage: python affected.py repository package@version ...
"""
import json
import subprocess
import sys


def git(root, *args):
    return subprocess.run(["git", "-C", root, *args], check=True,
                          capture_output=True, text=True).stdout


def entries(lock):
    """The name and version of everything that a lockfile lists."""
    for path, entry in lock.get("packages", {}).items():
        if path:
            name = entry.get("name") or path.split("node_modules/")[-1]
            yield name, entry.get("version")


def look(text, wanted):
    held = [f"{name}@{version}" for name, version in entries(json.loads(text))]
    names = {w.rpartition("@")[0] for w in wanted}
    near = {h for h in held if h.rpartition("@")[0] in names}
    return len(held), near & wanted, near - wanted


def files_now(root):
    for name in git(root, "ls-tree", "-r", "--name-only", "HEAD").splitlines():
        if name.endswith("package-lock.json"):
            yield name, git(root, "show", f"HEAD:{name}")


def files_ever(root):
    seen = set()
    for line in git(root, "log", "--all", "--format=", "--raw", "--no-abbrev",
                    "--", "*package-lock.json").splitlines():
        blob = line.split()[3]
        if blob.strip("0") and blob not in seen:
            seen.add(blob)
            yield git(root, "cat-file", "blob", blob)


def main(root, wanted):
    if git(root, "rev-parse", "--is-shallow-repository").strip() == "true":
        raise SystemExit("This copy has no full history: git fetch --unshallow")
    print("looking for", ", ".join(sorted(wanted)))
    total = 0
    for name, text in files_now(root):
        count, bad, other = look(text, wanted)
        total += count
        print(f"{name:<49}{count:>4} entries  "
              f"{', '.join(sorted(bad)) or 'none'}")
    print(f"{total} entries today")
    found, others, count = set(), set(), 0
    for text in files_ever(root):
        _, bad, other = look(text, wanted)
        found, others, count = found | bad, others | other, count + 1
    print(f"{count} earlier and present versions of these files: "
          f"{', '.join(sorted(found)) or 'none'}")
    print("other versions of the same packages, ever:",
          ", ".join(sorted(others)) or "none")


if __name__ == "__main__":
    main(sys.argv[1], set(sys.argv[2:]))
