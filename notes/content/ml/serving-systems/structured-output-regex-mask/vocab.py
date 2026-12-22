"""Writes gpt2-vocab.json for the RegexMask figure in structured-output.mdx.

The input is r50k_base.tiktoken, GPT-2's byte-level BPE vocabulary (50,256
ranked byte strings; token 50256 is <|endoftext|>), as shipped in the data/
directory of the gpt-tokenizer npm package; the file is read as data and
nothing from the package is executed. Each token's bytes are decoded as
UTF-8. The 0-based list index is the token id; a token whose bytes are not
valid UTF-8 on their own (a fragment of a multi-byte character) is written
as null, since a character-level automaton cannot consume it.

Usage, from notes/:
  python3 -I content/ml/serving-systems/structured-output-regex-mask/vocab.py PATH/r50k_base.tiktoken
"""

import base64
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main(path):
    raw = Path(path).read_bytes()
    print("sha256", hashlib.sha256(raw).hexdigest(), file=sys.stderr)
    ranks = {}
    for line in raw.decode("ascii").splitlines():
        if not line.strip():
            continue
        b64, rank = line.split()
        ranks[int(rank)] = base64.b64decode(b64)
    n = max(ranks) + 1
    assert sorted(ranks) == list(range(n)), "ranks are not contiguous"
    out = []
    fragments = 0
    for i in range(n):
        try:
            out.append(ranks[i].decode("utf-8"))
        except UnicodeDecodeError:
            out.append(None)
            fragments += 1
    (HERE / "gpt2-vocab.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{n} tokens, {fragments} byte fragments written as null", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv[1])
