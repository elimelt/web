"""The nine commands of the note's first figure, done in Git, against nine
changes another clone pushed first. Records what real Git says.

Usage: python3 git_session.py SCRATCHDIR      writes git-session.json

The laptop commits after every command. Each case is a new pair of clones of
one bare repository: the other clone commits its change and pushes, then the
laptop pushes, and reconciles with `git merge`, with `git rebase`, and with
`git rebase` when the whole trip is one commit ("squashed"). Where that is
clean, the laptop pushes again. `pushes` then shows what a push checks, and
`count` what a merge makes of two sales of one apple each.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
NOTES = "Milk\nBread\nEggs\nRice\nTea\nCall Sam\n"
SAVE1 = NOTES.replace("Milk", "Oat milk")
SAVE2 = NOTES.replace("Milk", "Oat milk, two")
START = {"notes.txt": NOTES, "todo.txt": "Pack\n", "old.txt": "Last year\n"}

# (the command as the figure shows it, what it does to the working tree)
LAPTOP = [
    ("write notes.txt", {"notes.txt": SAVE1}),
    ("write draft.txt", {"draft.txt": "The plan\n"}),
    ("mv draft.txt plan.txt", ("draft.txt", "plan.txt")),
    ("mkdir tmp", None),
    ("write tmp/scratch", {"tmp/scratch": "17 * 23 = 391\n"}),
    ("write notes.txt", {"notes.txt": SAVE2}),
    ("rm tmp/scratch", {"tmp/scratch": None}),
    ("rmdir tmp", None),
    ("rm old.txt", {"old.txt": None}),
]
OTHER = {
    "todo": {"todo.txt": "Pack\nLock the door\n"},
    "ideas": {"ideas.txt": "A boat\n"},
    "far": {"notes.txt": NOTES.replace("Call Sam", "Call Sam at 6")},
    "near": {"notes.txt": NOTES.replace("Milk", "Milk and butter")},
    "same": {"notes.txt": SAVE2},
    "plan": {"plan.txt": "Another plan\n"},
    "draft": {"draft.txt": "Another plan\n"},
    "scratch": {"tmp/scratch": "Do not delete\n"},
    "old": {"old.txt": "Last year, corrected\n"},
}


def git(cwd, *args, ok=True):
    env = dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_SYSTEM="/dev/null", LC_ALL="C",
               GIT_AUTHOR_DATE="2026-01-01T00:00:00Z", GIT_COMMITTER_DATE="2026-01-01T00:00:00Z",
               GIT_EDITOR="true")
    who = os.path.basename(cwd)
    p = subprocess.run(["git", "-c", f"user.name={who}", "-c", f"user.email={who}@example.invalid",
                        "-c", "init.defaultBranch=main", "-c", "advice.pushUpdateRejected=true", *args],
                       cwd=cwd, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if ok and p.returncode:
        raise SystemExit(f"git {args}: {p.stdout}")
    return p.returncode, p.stdout


def put(repo, files):
    for name, text in files.items():
        path = os.path.join(repo, name)
        if text is None:
            os.remove(path)
            if os.path.dirname(name) and not os.listdir(os.path.dirname(path)):
                os.rmdir(os.path.dirname(path))
        else:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write(text)


def commit(repo, message):
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", message)


def pair(root):
    """A server with the starting files, and two clones of it."""
    os.makedirs(root)
    laptop, other, server = (f"{root}/{x}" for x in ("laptop", "other", "server.git"))
    git(root, "init", "-q", "--bare", server)
    git(root, "clone", "-q", server, "laptop")
    put(laptop, START)
    commit(laptop, "start")
    git(laptop, "push", "-q", "origin", "HEAD:main")
    git(root, "clone", "-q", server, "other")
    git(laptop, "fetch", "-q")
    git(laptop, "branch", "-q", "--set-upstream-to=origin/main")
    return laptop, other


def work(repo, each=True):
    for text, change in LAPTOP:
        if change is None:          # Git records no empty folders
            continue
        if isinstance(change, tuple):
            os.rename(*(os.path.join(repo, n) for n in change))
        else:
            put(repo, change)
        if each:
            commit(repo, text)
    if not each:
        commit(repo, "the whole trip")


def to_send(repo):
    """What a push would carry: commits, trees, and every version of a file."""
    _, out = git(repo, "rev-list", "--objects", "origin/main..main")
    kinds = {"commit": 0, "tree": 0, "blob": 0}
    files = []
    for line in out.splitlines():
        oid, _, path = line.partition(" ")
        kind = git(repo, "cat-file", "-t", oid)[1].strip()
        kinds[kind] += 1
        if kind == "blob":
            files.append(path)
    return {**kinds, "files": sorted(files)}


def tree(repo):
    names = git(repo, "ls-files")[1].split()
    return {n: open(f"{repo}/{n}").read() for n in names}


def pushes(root):
    """A plain push asks if the server's tip is an ancestor of what is pushed,
    not if the server still is where origin/main says it was last seen."""
    out = {}

    def push(repo, *args):
        seen, mine = (git(repo, "rev-parse", r)[1].strip() for r in ("origin/main", "main"))
        server = git(f"{os.path.dirname(repo)}/server.git", "rev-parse", "main")[1].strip()
        ancestor = git(repo, "merge-base", "--is-ancestor", server, "main", ok=False)[0] == 0
        code, text = git(repo, "push", *args, "origin", "main", ok=False)
        return {"server_where_last_seen": server == seen, "server_tip_is_ancestor": ancestor,
                "accepted": code == 0, "says": text.replace(root, "").splitlines()}

    laptop, _ = pair(f"{root}/push-squashed-late")
    work(laptop)
    git(laptop, "push", "-q", "origin", "main")
    git(laptop, "reset", "-q", "--soft", "HEAD~7")
    commit(laptop, "the whole trip")
    out["squashed after pushing, nobody else pushed"] = push(laptop)
    for name, args in (("plain", ()), ("lease", ("--force-with-lease",))):
        laptop, other = pair(f"{root}/push-moved-{name}")
        put(other, OTHER["todo"])
        commit(other, "the other laptop")
        git(other, "push", "-q", "origin", "main")
        git(laptop, "pull", "-q", other, "main")    # not through the server
        work(laptop)
        out[f"server moved, its tip pulled from the other laptop, {name}"] = push(laptop, *args)
    return out


def count(root):
    """Both laptops sell one of ten apples and write down how many are left."""
    laptop, other = pair(f"{root}/count")
    put(laptop, {"apples.txt": "10\n"})
    commit(laptop, "ten apples")
    git(laptop, "push", "-q", "origin", "main")
    git(other, "pull", "-q", "origin", "main")
    for repo in (laptop, other):
        put(repo, {"apples.txt": "9\n"})
        commit(repo, "sold 1")
    git(other, "push", "-q", "origin", "main")
    git(laptop, "fetch", "-q")
    code, _ = git(laptop, "merge", "--no-edit", "origin/main", ok=False)
    return {"clean": code == 0, "left": tree(laptop)["apples.txt"].strip()}


def main(root):
    out = {"git": git("/", "--version")[1].strip(), "send": {}, "cases": {}}
    for name, each in (("each", True), ("once", False)):
        laptop, _ = pair(f"{root}/send-{name}")
        work(laptop, each)
        out["send"][name] = to_send(laptop)
    for name, change in OTHER.items():
        case = out["cases"][name] = {}
        for how in ("merge", "rebase", "squashed"):
            laptop, other = pair(f"{root}/{name}-{how}")
            work(laptop, each=how != "squashed")
            put(other, change)
            commit(other, "the other laptop")
            git(other, "push", "-q", "origin", "main")
            code, text = git(laptop, "push", "origin", "main", ok=False)
            assert code == 1 and "[rejected]" in text
            case["push"] = text.replace(root, "")
            git(laptop, "fetch", "-q")
            args = ("merge", "--no-edit", "origin/main") if how == "merge" else ("rebase", "origin/main")
            code, text = git(laptop, *args, ok=False)
            r = case[how] = {"clean": code == 0, "says": [t for t in text.replace("\r", "\n").replace("\x1b[K", "").splitlines() if t.strip()]}
            if code == 0:
                r["tree"] = tree(laptop)
                git(laptop, "push", "-q", "origin", "main")     # fails loudly if refused
                r["second_push"] = True
            else:
                r["unmerged"] = sorted({x.split("\t")[1] for x in git(laptop, "ls-files", "-u")[1].splitlines()})
                if how != "merge":
                    r["stopped_at"] = git(laptop, "log", "-1", "--format=%s", "REBASE_HEAD")[1].strip()
    out["pushes"] = pushes(root)
    out["count"] = count(root)
    plain = [p for k, p in out["pushes"].items() if not k.endswith("lease")]
    assert all(p["accepted"] == p["server_tip_is_ancestor"] for p in plain)
    assert all(p["accepted"] != p["server_where_last_seen"] for p in plain)
    with open(f"{HERE}/git-session.json", "w") as f:
        json.dump(out, f, indent=1)
    print(out["git"], out["send"])
    for name, c in out["cases"].items():
        print(name, "merge", c["merge"]["clean"], "rebase", c["rebase"]["clean"], c["rebase"].get("stopped_at"),
              "squashed", c["squashed"]["clean"])
    for name, p in out["pushes"].items():
        print(name, "->", "accepted" if p["accepted"] else "refused")


if __name__ == "__main__":
    main(os.path.abspath(sys.argv[1]))
