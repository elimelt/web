"""A toy package is locked, damaged, and replaced by a worse version.

The package is one file that adds up prices. Its next version adds one
to every sum. All files are written to a temporary folder.
"""
import pathlib
import tempfile

from lock import check, lock

GOOD = "def total(prices):\n    return sum(prices)\n"
WORSE = "def total(prices):\n    return sum(prices) + 1\n"


def total_of(folder):
    names = {}
    exec((folder / "till.py").read_text(), names)
    return names["total"]([2, 3])


def main():
    with tempfile.TemporaryDirectory() as tmp:
        folder = pathlib.Path(tmp)
        file = folder / "till.py"
        rows = []

        def look(what, entry):
            verdict = "ok" if check(folder, entry) else "REFUSED"
            rows.append(f"{what:<27}{verdict:<9}{total_of(folder)}")

        file.write_text(GOOD)
        first = lock(folder, "1.0")
        look("1.0, as locked", first)

        file.write_text(GOOD + "#")
        look("1.0, one byte added", first)

        file.write_text(WORSE)
        look("1.1, against the old entry", first)
        look("1.1, after locking it", lock(folder, "1.1"))
        return ["What is in the folder      Check    2 + 3"] + rows


if __name__ == "__main__":
    print("\n".join(main()))
