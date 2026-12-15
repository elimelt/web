"""Cost of computing a token mask from a regular expression, on two real
vocabularies.

The regex is the one a JSON-schema compiler would emit for a small object
schema. It is compiled to a DFA (interegular, the library Outlines uses), and
the vocabulary is indexed by walking every token from every DFA state, once
token by token and once through a character trie of the vocabulary (tokens
that share a prefix share the walk). The script reports the index size, the
characters examined, how the allowed sets are distributed, and the per-step
time of computing a mask by scanning the vocabulary against looking it up.

Vocabularies: T5's SentencePiece vocabulary (32,000 pieces) and o200k_base
(the GPT-4o BPE vocabulary, 200,000 entries), read from the gpt-tokenizer npm
package's data file without executing it.

Usage, from notes/:
  python3 content/ml/serving-systems/structured-output/mask_cost.py SPM.model O200K_JS
"""

import json
import platform
import re
import statistics
import sys
import time
from pathlib import Path

import interegular
import numpy as np
import sentencepiece as spm

HERE = Path(__file__).resolve().parent

STR = r'"([^"\\\x00-\x1f]|\\["\\/bfnrt])*"'
WS = r"[ ]?"
INT = r"-?(0|[1-9][0-9]*)"
# {"name": string, "age": integer, "tags": [string, ...]} with optional single spaces
REGEX = (
    r"\{" + WS + r'"name"' + WS + ":" + WS + STR + WS + "," + WS
    + r'"age"' + WS + ":" + WS + INT + WS + "," + WS
    + r'"tags"' + WS + ":" + WS + r"\[" + WS + "(" + STR + "(" + WS + "," + WS + STR + ")*" + ")?" + WS + r"\]"
    + WS + r"\}"
)


def t5_vocab(path):
    sp = spm.SentencePieceProcessor(model_file=path)
    out = []
    for i in range(sp.get_piece_size()):
        if sp.is_control(i) or sp.is_unknown(i):
            continue
        out.append(sp.id_to_piece(i).replace("▁", " "))
    return out


JS_ESC = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}


def js_string(body):
    """Decode the body of a double-quoted JavaScript string literal."""
    out, i = [], 0
    while i < len(body):
        c = body[i]
        if c != "\\":
            out.append(c)
            i += 1
            continue
        e = body[i + 1]
        if e == "x":
            out.append(chr(int(body[i + 2:i + 4], 16)))
            i += 4
        elif e == "u" and body[i + 2] == "{":
            j = body.index("}", i)
            out.append(chr(int(body[i + 3:j], 16)))
            i = j + 1
        elif e == "u":
            out.append(chr(int(body[i + 2:i + 6], 16)))
            i += 6
        else:
            out.append(JS_ESC.get(e, e))
            i += 2
    return "".join(out).encode("utf-16", "surrogatepass").decode("utf-16")


def o200k_vocab(path):
    """The data file is a JS module holding arrays whose entries are string
    literals, or byte arrays for tokens that are not valid UTF-8 alone. It is
    parsed as text, never executed."""
    src = Path(path).read_text()
    toks, skipped = [], 0
    for m in re.finditer(r"const c\d+ = \[\n(.*?)\n\];", src, re.S):
        in_bytes = False
        for line in m.group(1).split("\n"):
            line = line.strip().rstrip(",")
            if in_bytes:
                in_bytes = not line.endswith("]")
            elif line.startswith('"'):
                toks.append(js_string(line[1:-1]))
            elif line.startswith("["):
                skipped += 1
                in_bytes = not line.endswith("]")
            elif line:
                raise ValueError(line[:40])
    return toks, skipped


class DFA:
    def __init__(self, regex):
        fsm = interegular.parse_pattern(regex).to_fsm().reduce()
        self.alpha = fsm.alphabet
        self.other = fsm.alphabet[interegular.fsm.anything_else]
        self.map = {s: dict(t) for s, t in fsm.map.items()}
        self.initial = fsm.initial
        self.finals = set(fsm.finals)
        self.states = sorted(fsm.states)
        # live states: those from which a final state is reachable
        live = set(self.finals)
        changed = True
        while changed:
            changed = False
            for s, t in self.map.items():
                if s not in live and any(d in live for d in t.values()):
                    live.add(s)
                    changed = True
        self.live = live

    def step(self, s, ch):
        sym = self.alpha[ch] if ch in self.alpha else self.other
        d = self.map.get(s, {}).get(sym)
        return d if d in self.live else None


def walk(dfa, s, tok):
    steps = 0
    for ch in tok:
        steps += 1
        s = dfa.step(s, ch)
        if s is None:
            return None, steps
    return s, steps


def index_naive(dfa, vocab):
    idx, steps = {}, 0
    for s in dfa.live:
        allowed = []
        for i, tok in enumerate(vocab):
            d, n = walk(dfa, s, tok)
            steps += n
            if d is not None:
                allowed.append(i)
        idx[s] = allowed
    return idx, steps


def build_trie(vocab):
    root = {}
    for i, tok in enumerate(vocab):
        node = root
        for ch in tok:
            node = node.setdefault(ch, {})
        node.setdefault(None, []).append(i)
    return root


def index_trie(dfa, trie):
    idx, steps = {}, 0
    for s0 in dfa.live:
        allowed = []
        stack = [(trie, s0)]
        while stack:
            node, s = stack.pop()
            for ch, child in node.items():
                if ch is None:
                    allowed.extend(child)
                    continue
                steps += 1
                d = dfa.step(s, ch)
                if d is not None:
                    stack.append((child, d))
        idx[s0] = sorted(allowed)
    return idx, steps


def measure(name, vocab, dfa, skipped=0):
    V = len(vocab)
    t = time.perf_counter()
    naive, naive_steps = index_naive(dfa, vocab)
    t_naive = time.perf_counter() - t
    t = time.perf_counter()
    trie = build_trie(vocab)
    t_trie_build = time.perf_counter() - t
    t = time.perf_counter()
    tri, trie_steps = index_trie(dfa, trie)
    t_trie = time.perf_counter() - t
    assert all(sorted(naive[s]) == tri[s] for s in dfa.live)
    sizes = [len(naive[s]) for s in dfa.live]
    # per-step mask: scan the vocabulary from one state vs look the state up and
    # expand to a boolean mask (what the sampler consumes)
    scan_times, look_times = [], []
    for s in sorted(dfa.live):
        t = time.perf_counter()
        m = np.zeros(V, dtype=bool)
        for i, tok in enumerate(vocab):
            if walk(dfa, s, tok)[0] is not None:
                m[i] = True
        scan_times.append(time.perf_counter() - t)
        t = time.perf_counter()
        for _ in range(100):
            m2 = np.zeros(V, dtype=bool)
            m2[tri[s]] = True
        look_times.append((time.perf_counter() - t) / 100)
        assert (m == m2).all()
    return {
        "vocab": name, "V": V, "skipped_byte_tokens": skipped,
        "dfa_states": len(dfa.states), "live_states": len(dfa.live),
        "start_allowed": len(naive.get(dfa.initial, [])) if dfa.initial in dfa.live else 0,
        "allowed_min": min(sizes), "allowed_median": statistics.median(sizes), "allowed_max": max(sizes),
        "states_over_half": sum(x > V / 2 for x in sizes),
        "states_under_100": sum(x < 100 for x in sizes),
        "index_entries": sum(sizes),
        "index_bytes_lists_int32": 4 * sum(sizes),
        "index_bytes_bitmask": len(dfa.live) * ((V + 7) // 8),
        "index_bytes_smaller_of": sum(min(4 * x, 4 * (V - x)) for x in sizes),
        "chars_naive": naive_steps, "chars_trie": trie_steps,
        "trie_share": trie_steps / naive_steps,
        "build_s_naive": round(t_naive, 2), "build_s_trie": round(t_trie, 2), "trie_build_s": round(t_trie_build, 2),
        "scan_ms_median": 1e3 * statistics.median(scan_times), "scan_ms_max": 1e3 * max(scan_times),
        "lookup_us_median": 1e6 * statistics.median(look_times),
        "allowed_by_state": {str(s): len(naive[s]) for s in sorted(dfa.live)},
    }


def main(spm_path, o200k_js):
    dfa = DFA(REGEX)
    out = {"regex": REGEX}
    out["t5"] = measure("T5 SentencePiece", t5_vocab(spm_path), dfa)
    toks, skipped = o200k_vocab(o200k_js)
    out["o200k"] = measure("o200k_base", toks, dfa, skipped)
    out["env"] = {"python": platform.python_version(), "numpy": np.__version__,
                  "interegular": getattr(interegular, "__version__", "0.3.3"), "machine": platform.machine()}
    (HERE / "mask_cost.json").write_text(json.dumps(out, indent=1))
    for k in ("t5", "o200k"):
        print(json.dumps({a: b for a, b in out[k].items() if a != "allowed_by_state"}, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:3])
