"""Download, check and load the seven public request traces.

Every trace lists, per request, a hash for each block of the prompt. The
Mooncake hashes already cover the whole prefix (one id never appears under two
different parents). The Bailian ids of trace A and trace B hash a block's own
tokens, so the same id can follow different prefixes. load() therefore renames
every block by (name of the block before it, id), which is the chained name a
prefix cache uses, and leaves already chained ids equivalent.
"""
import hashlib, json, os, urllib.request
import numpy as np

CACHE = os.environ.get("TRACE_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../../work/notebook-data/kv-traces"))
MOON = "https://raw.githubusercontent.com/kvcache-ai/Mooncake/main/FAST25-release/traces/"
QWEN = "https://media.githubusercontent.com/media/alibaba-edu/qwen-bailian-usagetraces-anon/main/"
TRACES = {
    # name: (url, sha256, tokens per block, timestamp units per second)
    "mooncake-conversation": (MOON + "conversation_trace.jsonl", "b8cbb061a85206d729d91cdc2981f43c9e0d99209dce588d3af5f7934408b9df", 512, 1000),
    "mooncake-toolagent": (MOON + "toolagent_trace.jsonl", "48a2db1a13d3bc05e6330140c64f604ba366df20d3c9e128b5c35a01c1fa5f71", 512, 1000),
    "mooncake-synthetic": (MOON + "synthetic_trace.jsonl", "bd070915a98fc0ed264d7cfef2ce746002eb3076a695ec31ba2674c0111ec131", 512, 1000),
    "bailian-chat": (QWEN + "qwen_traceA_blksz_16.jsonl", "07cedc9ed8aff301994ac68ed4aede8123b7603673575eeba9dd677de663db17", 16, 1),
    "bailian-api": (QWEN + "qwen_traceB_blksz_16.jsonl", "68e3f98e2d601d60d0abf4b89bc8a3654372abab7b1cde6373a13d0054379d59", 16, 1),
    "bailian-thinking": (QWEN + "qwen_thinking_blksz_16.jsonl", "41ac36d9d1b54d084eeb6b05e9d142ba9d02f8bf79cfc9fff418d8ab7cdee906", 16, 1),
    "bailian-coder": (QWEN + "qwen_coder_blksz_16.jsonl", "3d74974cebb7bccb69b1ca6ea210a44d9a3033443c0271ed015327284dea1aff", 16, 1),
}


def path(name):
    url, sha, _, _ = TRACES[name]
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, url.rsplit("/", 1)[1])
    if not os.path.exists(p):
        urllib.request.urlretrieve(url, p)
    h = hashlib.sha256()
    with open(p, "rb") as f:
        while chunk := f.read(1 << 22):
            h.update(chunk)
    assert h.hexdigest() == sha, f"{p}: checksum differs"
    return p


def load(name):
    """Requests in arrival order, with chained block names for full blocks only."""
    _, _, size, per_second = TRACES[name]
    names, flat, start = {}, [], [0]
    t, inp, out, chat, parent = [], [], [], [], []
    raw_parent, reused_ids = {}, 0
    with open(path(name)) as f:
        for line in f:
            r = json.loads(line)
            n = r["input_length"]
            prev = -1
            for i in r["hash_ids"][: n // size]:
                if raw_parent.setdefault(i, prev) != prev:
                    reused_ids += 1
                prev = names.setdefault((prev, i), len(names))
                flat.append(prev)
            start.append(len(flat))
            t.append(r["timestamp"] / per_second)
            inp.append(n)
            out.append(r["output_length"])
            chat.append(r.get("chat_id", len(chat)))
            parent.append(r.get("parent_chat_id", -1))
    return dict(name=name, size=size, t=np.array(t), inp=np.array(inp), out=np.array(out), chat=np.array(chat), parent=np.array(parent),
                blocks=np.array(flat, dtype=np.int64), start=np.array(start, dtype=np.int64), distinct=len(names), ids_under_two_parents=reused_ids)
