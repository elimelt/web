"""Writes astronaut-head-48.json for the graph-cut segmentation figure in
network-flows.mdx: the 96 x 96 crop of math/linear-algebra/svd/astronaut_256.png
around the astronaut's head (columns 56-151, rows 0-95), box-downsampled to
48 x 48 grayscale, as row-major intensities 0-255 and as a base64 PNG for the
figure's build-time markup.

    python3 astronaut_head.py
"""

import base64
import io
import json
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[2] / "math" / "linear-algebra" / "svd" / "astronaut_256.png"
CROP = (56, 0, 152, 96)
SIZE = 48

img = Image.open(SRC).convert("L").crop(CROP).resize((SIZE, SIZE), Image.BOX)
buf = io.BytesIO()
img.save(buf, format="PNG", optimize=True)
out = {
    "source": "math/linear-algebra/svd/astronaut_256.png",
    "crop": list(CROP),
    "width": SIZE,
    "height": SIZE,
    "pixels": list(img.tobytes()),
    "png": base64.b64encode(buf.getvalue()).decode(),
}
(HERE / "astronaut-head-48.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
print(len(buf.getvalue()), "byte PNG")
