"""First digits of file sizes on one machine and of the lengths of this site's notes.

python3 digits.py > digits.txt    writes digits.json for the figure beside it.
The sizes are of whatever machine runs this, so another one gives other counts.
"""
import collections, json, math, os, re, stat, subprocess
from pathlib import Path

HERE = Path(__file__).parent
COMMIT = "1d2792e"  # the site before the probability series
STEPS = 24          # factors 10^(k/24)
BINS = 12           # histogram bars per decade
BENFORD = [math.log10(1 + 1 / d) for d in range(1, 10)]


def file_sizes(root="/usr"):
    seen, sizes = set(), []
    for folder, _, files in os.walk(root):
        for f in files:
            s = os.lstat(os.path.join(folder, f))
            if stat.S_ISREG(s.st_mode) and (s.st_dev, s.st_ino) not in seen:
                seen.add((s.st_dev, s.st_ino))
                sizes.append((s.st_size, folder))
    return sizes


def note_words():
    git = lambda *a: subprocess.run(["git", *a], cwd=HERE, capture_output=True, text=True, check=True).stdout
    top = git("rev-parse", "--show-toplevel").strip()
    names = [n for n in git("-C", top, "ls-tree", "-r", "--name-only", COMMIT, "notes/content").splitlines() if re.search(r"\.mdx?$", n)]
    pages = len(names)
    names = [n for n in names if not re.search(r"/(index|README)\.mdx?$|/(templates|slides|thoughts)/", n)]
    print(f"\nPages: {pages}, notes among them: {len(names)}. Left out: section indexes, READMEs, templates, slides and thoughts.")
    words = []
    for n in names:
        text = git("show", f"{COMMIT}:{n}")
        words.append(len(re.sub(r"\A---.*?\n---\n", "", text, flags=re.S).split()))
    return words


def digit_shares(values, k):
    """Share of each first digit after multiplying by 10^(k/STEPS)."""
    count = collections.Counter()
    for v, times in collections.Counter(values).items():
        if k == 0:
            d = int(str(v)[0])
        else:
            place = (math.log10(v) + k / STEPS) % 1
            d = int(10 ** place + 1e-12)
        count[d] += times
    return [count[d] / len(values) for d in range(1, 10)]


def report(name, values):
    values = [v for v in values if v > 0]
    n = len(values)
    logs = sorted(math.log10(v) for v in values)
    hist = collections.Counter(math.floor(math.log10(v) * BINS + 1e-9) for v in values)
    shares = [digit_shares(values, k) for k in range(STEPS)]
    print(f"\n{name}: {n} above zero, smallest {min(values)}, largest {max(values)}")
    print(f"  middle 80% from {10 ** logs[n // 10]:.0f} to {10 ** logs[9 * n // 10]:.0f}, median {10 ** logs[n // 2]:.0f}")
    print("  first digit   ", *(f"{d:6}" for d in range(1, 10)))
    print("  Benford %     ", *(f"{100 * b:6.1f}" for b in BENFORD))
    print("  measured %    ", *(f"{100 * s:6.1f}" for s in shares[0]))
    print("  lowest %      ", *(f"{100 * min(s[d] for s in shares):6.1f}" for d in range(9)), " over all 24 factors")
    print("  highest %     ", *(f"{100 * max(s[d] for s in shares):6.1f}" for d in range(9)))
    top = max(hist, key=hist.get)
    print(f"  tallest bar, {BINS} a decade: {hist[top] / n * BINS:.2f} per decade, from {10 ** (top / BINS):.0f} to {10 ** ((top + 1) / BINS):.0f}")
    rises = sum(max(0, hist[i] - hist[i - 1]) for i in range(min(hist), max(hist) + 1)) / n * BINS
    print(f"  the rises from bar to bar add up to {rises:.2f} per decade")
    print("  off from Benford %", *(f"{100 * (s / b - 1):+6.1f}" for s, b in zip(shares[0], BENFORD)))
    linear = collections.Counter(v // 100 for v in values)
    low = max(linear, key=linear.get)
    print(f"  tallest bar 100 wide on a plain axis: {low * 100} to {low * 100 + 99}, holds {100 * linear[low] / n:.1f}%")
    lo, hi = min(hist), max(hist)
    return {"n": n, "from": lo, "hist": [hist[i] for i in range(lo, hi + 1)], "shares": [[round(x, 5) for x in s] for s in shares]}


if __name__ == "__main__":
    pairs = file_sizes()
    sizes = [s for s, _ in pairs]
    print(f"/usr on Ubuntu 24.04: {len(sizes)} files, {sizes.count(0)} of them empty")
    out = {"sizes": report("File sizes in bytes", sizes)}
    icons = [s for s, f in pairs if s > 0 and "/icons/ubuntu-mono-" in f]
    fives = sum(str(s)[0] == "5" for s in icons)
    rest = [s for s, f in pairs if s > 0 and "/icons/ubuntu-mono-" not in f]
    print(f"  files under icons/ubuntu-mono-*: {len(icons)}, first digit 5: {fives}")
    print(f"  first digit 5 without them: {100 * sum(str(s)[0] == '5' for s in rest) / len(rest):.1f}%")
    counted = note_words()
    out["words"] = report(f"Words per note, commit {COMMIT}", counted)
    for k in range(0, STEPS, 2):
        print(f"  times {10 ** (k / STEPS):5.2f}: share of each first digit %", *(f"{100 * s:5.1f}" for s in out["words"]["shares"][k]))
    print(f"  begin with 2 {100 * sum(str(v)[0] == '2' for v in counted) / len(counted):.1f}%, 1 {100 * sum(str(v)[0] == '1' for v in counted) / len(counted):.1f}%")
    (HERE / "digits.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
