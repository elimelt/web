"""The two lines at the top of the note: the first version at a real price for
one hash, 600,000 rounds, asked once about a name with an account and once
about one without. Every version is asked, five times over; opening.json."""

import json
import tempfile

from record import ask, start

runs = {}
for version in ("first", "second", "third"):
    with tempfile.TemporaryDirectory() as folder:
        p, port = start(version, 600_000, folder, ["petrel"])
        try:
            ask(port, "petrel"), ask(port, "quince")
            runs[version] = []
            for _ in range(5):
                a, b = ask(port, "petrel"), ask(port, "quince")
                assert a[0] == b[0]
                runs[version].append([a[1] / 1e6, b[1] / 1e6])
            if version == "first":
                for name, (said, took) in (("petrel", a), ("quince", b)):
                    ms = took / 1e6
                    print(f"{name}  {said}  {ms:3.{0 if ms > 10 else 1}f} ms")
        finally:
            p.kill()
with open("opening.json", "w") as f:
    json.dump({"ms_petrel_and_quince": runs}, f)
