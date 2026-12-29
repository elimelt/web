"""Asks Python itself for every state of the note's figure.

Writes the six small modules to a folder, adds one import at the end of one
of them, runs `python3 -X importtime -c 'import app'`, and keeps the names in
the order they are printed, which is the order they close in, with the depth
the indent shows. Then runs the circular imports of the note: from either
file, with the files elsewhere on PYTHONPATH and from inside their folder, and
from an app.py beside them that imports both, in either order.

    python3 -I imports.py > imports.json
"""

import json
import os
import re
import subprocess
import sys
import tempfile

FILES = {
    "app": ["db", "web"],
    "db": ["log"],
    "log": ["config"],
    "config": [],
    "web": ["log", "auth"],
    "auth": ["db"],
}


def python(files, *args, inside=False):
    with tempfile.TemporaryDirectory() as folder:
        for name, source in files.items():
            with open(f"{folder}/{name}.py", "w") as f:
                f.write(source)
        env = {**os.environ, "PYTHONPATH": folder, "PYTHONDONTWRITEBYTECODE": "1"}
        args = [a.replace("FOLDER", folder) for a in args]
        run = subprocess.run([sys.executable, *args], cwd=folder if inside else "/", env=env, capture_output=True, text=True)
        return run.returncode, run.stderr.replace(folder, "")


def trace(graph):
    files = {u: "".join(f"import {v}\n" for v in vs) for u, vs in graph.items()}
    code, err = python(files, "-X", "importtime", "-c", "import app")
    assert code == 0, err
    rows = re.findall(r"^import time:[^|]*\|[^|]*\|(\s+)(\w+)$", err, re.M)
    return [[name, (len(indent) - 1) // 2] for indent, name in rows if name in graph]


def states():
    yield "", FILES
    for u in FILES:
        for v in FILES:
            if u != v and v not in FILES[u]:
                yield f"{u}>{v}", {**FILES, u: [*FILES[u], v]}


if __name__ == "__main__":
    knot = {"config": "import log\nLEVEL = 1\n", "log": "from config import LEVEL\n"}
    out = {
        "python": sys.version.split()[0],
        "states": {name: trace(graph) for name, graph in states()},
        "import config": python(knot, "-c", "import config"),
        "import log": python(knot, "-c", "import log"),
        "import config, in the folder": python(knot, "-c", "import config", inside=True),
        "app.py: log, config": python({**knot, "app": "import log\nimport config\n"}, "FOLDER/app.py"),
        "app.py: config, log": python({**knot, "app": "import config\nimport log\n"}, "FOLDER/app.py"),
    }
    print(json.dumps(out, indent=1))
