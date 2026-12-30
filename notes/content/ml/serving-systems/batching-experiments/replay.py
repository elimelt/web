"""Runs the note's loop, serve.py, on the Azure conversation trace: as printed,
and with either or both of its `if` lines deleted.

    python3 replay.py WORK_DIR            # seconds; writes replay.json and the figure's data
    python3 replay.py WORK_DIR --loop     # minutes; the whole trace through serve.py itself, compared with replay.json
    python3 replay.py --check             # small cases worked by hand, no download

WORK_DIR caches two public files, checked against their SHA-256: the Azure LLM
inference trace 2023 (conversations) and Splitwise's profiling table.

A pass is priced in two ways. "h100" is the median time Splitwise measured for
Llama-2-70B on four H100s at each batch size (512-token prompts), with straight
lines between. "cpu" is cost_model.json: this folder's own timings of a small
model, plus 3.1 us for every token of context. The runs count writing only.
Reading prompts is added apart, under "prompts": Splitwise's median time for one
prompt by its length, with straight lines between, for every request of the
trace, read one at a time while nobody writes. No prompt was timed on the CPU.
All requests are queued at the start, in the order of the trace, and counting
stops at the pass that begins with nobody left waiting. The whole trace goes
through count(), which jumps from one finished answer to the next. It is
compared with serve.py on the first 2,000 requests at every run, and on all of
them with --loop.
"""

import csv
import hashlib
import json
import statistics as st
import sys
import urllib.request
from collections import defaultdict, deque
from pathlib import Path

HERE = Path(__file__).parent
FIGURE = HERE.parents[3] / "src/figures/ml/serving-systems/batching/seat-map/data.json"
FILES = {
    "trace": ("https://raw.githubusercontent.com/Azure/AzurePublicDataset/master/data/AzureLLMInferenceTrace_conv.csv",
              "2f1e5b666d4e3055fdbba98598ce2ec307767b9064e03e2fa46676dbcc7d0bf8"),
    "perf": ("https://raw.githubusercontent.com/Mutinifni/splitwise-sim/main/data/perf_model.csv",
             "dbbe505d1d64fc4bd1ec03c50edf944643586de4f68a81e94cbd55dd5bdfbf41"),
}
SEATS = (4, 16, 64)
JOIN, LEAVE = "        if not batch:\n", "        if all(r.done for r in batch):\n"
VARIANTS = {"printed": (), "join": (JOIN,), "leave": (LEAVE,), "both": (JOIN, LEAVE)}
WINDOW_S, SHOWN = 120, 900   # the figure: seconds drawn, requests it carries

# Llama-3-8B on one 80 GB H100, as in the memory management and performance modeling notes.
WEIGHTS_B, KV_B, SLOTS, HBM = 16e9, 128 * 1024, 458_752, 3.35e12
PARAMS, FLOPS = 8e9, 989e12   # two operations a parameter for each token read; the H100's dense 16-bit peak

# Llama-2-70B on the four H100s of the table: 80 layers, 8 key-value heads of 128 numbers, 16 bits each.
GPUS, WEIGHTS_70B, KV_70B = 4, 138e9, 80 * 2 * 8 * 128 * 2
PROFILE_CONTEXT = 512 + 64   # the profile's prompt, and half of the 128 tokens it writes


def loop(deleted):
    """serve() with some `if` lines deleted and what was under them moved left."""
    out, shift = [], False
    for line in (HERE / "serve.py").read_text().splitlines(keepends=True):
        if line in deleted:
            shift = True
            continue
        if shift and not line.startswith(" " * 12):
            shift = False
        out.append(line[4:] if shift else line)
    scope = {}
    exec("".join(out), scope)
    return scope["serve"]


class Request:
    __slots__ = ("id", "context", "left", "done")

    def __init__(self, id, prompt, answer):
        self.id, self.context, self.left, self.done = id, prompt, answer, False


def run(serve, pairs, seats, prices):
    """Replays pairs of (prompt, answer) and totals the passes that begin with somebody waiting."""
    queue = deque(Request(i, p, d) for i, (p, d) in enumerate(pairs))
    passes = tokens = computed = 0
    seconds = [0.0] * len(prices)

    def one_pass(batch):
        nonlocal passes, tokens, computed
        if queue:
            passes += 1
            computed += len(batch)
            tokens += sum(not r.done for r in batch)
            context = sum(r.context for r in batch)
            for i, price in enumerate(prices):
                seconds[i] += price(len(batch), context)
        for r in batch:
            r.context += 1
            r.left -= 1
            r.done = r.left <= 0

    serve(queue, seats, one_pass)
    return dict(passes=passes, tokens=tokens, computed=computed, seconds=seconds)


def count(name, pairs, seats, prices):
    """What run() returns for a variant, found one finished answer at a time instead of one pass at a time."""
    join, leave = name in ("join", "both"), name in ("leave", "both")
    nxt = passes = tokens = computed = 0
    seconds = [0.0] * len(prices)
    batch = []   # [context, left]
    while True:
        if join or not batch:
            take = pairs[nxt:nxt + seats - len(batch)]
            nxt += len(take)
            batch += [[p, d] for p, d in take]
        if nxt >= len(pairs):
            return dict(passes=passes, tokens=tokens, computed=computed, seconds=seconds)
        n = len(batch)
        writing = [r[1] for r in batch if r[1] > 0]
        m = min(writing)
        context = sum(r[0] for r in batch) + n * (m - 1) / 2   # the mean over the m passes
        passes += m
        computed += n * m
        tokens += len(writing) * m
        for i, price in enumerate(prices):
            seconds[i] += m * price(n, context)
        for r in batch:
            r[0] += m
            r[1] -= m
        if leave or all(r[1] <= 0 for r in batch):
            batch = [r for r in batch if r[1] > 0]


def same(a, b):
    return all(a[k] == b[k] for k in ("passes", "tokens", "computed")) and all(
        abs(x - y) < 1e-6 * y for x, y in zip(a["seconds"], b["seconds"]))


def between(points):
    xs = sorted(points)

    def at(b):
        if b in points:
            return points[b]
        lo, hi = max(x for x in xs if x < b), min(x for x in xs if x > b)
        return points[lo] + (points[hi] - points[lo]) * (b - lo) / (hi - lo)

    return [None] + [at(b) for b in range(1, xs[-1] + 1)]


def fetch(name, work):
    url, digest = FILES[name]
    path = Path(work) / url.rsplit("/", 1)[1]
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(url, path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise SystemExit(f"{path}: SHA-256 mismatch")
    with open(path) as f:
        return list(csv.DictReader(f))


def h100(rows):
    by_batch = defaultdict(list)
    for r in rows:
        if (r["model"], r["hardware"], r["tensor_parallel"], r["prompt_size"]) == ("llama2-70b", "h100-80gb", "4", "512"):
            by_batch[int(r["batch_size"])].append(float(r["token_time"]) / 1e3)
    return {b: st.median(v) for b, v in by_batch.items()}


def reading(rows, pairs):
    """Seconds to read every prompt of the trace, one at a time."""
    by_length = defaultdict(list)
    for r in rows:
        if (r["model"], r["hardware"], r["tensor_parallel"], r["batch_size"]) == ("llama2-70b", "h100-80gb", "4", "1"):
            by_length[int(r["prompt_size"])].append(float(r["prompt_time"]) / 1e3)
    points = sorted((p, st.median(v)) for p, v in by_length.items())

    def one(p):
        if p >= points[-1][0]:
            return points[-1][1] * p / points[-1][0]
        for (a, x), (b, y) in zip(points, points[1:]):
            if p < b:
                return x + (y - x) * max(0, p - a) / (b - a)

    return sum(one(p) for p, _ in pairs)


def with_prompts(pairs, seconds, points, runs):
    """Rates once the prompts are read too: every token written brings its share of the reading."""
    share = seconds / sum(d for _, d in pairs)
    full = {b: dict(pass_ms=1e3 * t, tokens_per_s=b / t, pass_ms_with_prompts=1e3 * (t + b * share),
                    tokens_per_s_with_prompts=b / (t + b * share)) for b, t in sorted(points.items())}
    return dict(mean_ms=1e3 * seconds / len(pairs), full_batch=full,
                runs={k: 1 / (1 / r["h100_tokens_per_s"] + share) for k, r in runs.items()},
                seat_free_every_s={b: t * sum(d for _, d in pairs) / len(pairs) / b for b, t in sorted(points.items())})


def fits(pairs, slots):
    """Requests that fit in `slots` tokens of cache: by the time each spends there, and by plain means."""
    n = len(pairs)
    d = sum(a for _, a in pairs) / n
    p = sum(q for q, _ in pairs) / n
    held = sum(q * a + a * a / 2 for q, a in pairs) / n
    return dict(weighted=d * slots / held, plain=slots / (p + d / 2), mean_context=held / d,
                mean_prompt=p, mean_prompt_in_batch=sum(q * a for q, a in pairs) / n / d,
                mean_answer=d, mean_answer_in_batch=sum(a * a for _, a in pairs) / n / d)


def floors(f):
    """What memory and the GPU's peaks allow: the 8B model on one H100, full, and the 70B model on the table's four."""
    per_request = f["mean_context"] * KV_B
    full = (WEIGHTS_B + SLOTS * KV_B) / HBM
    newcomers = f["weighted"] / f["mean_answer"]   # that many leave, and join, at each pass
    prompt = 2 * PARAMS * f["mean_prompt"] / FLOPS
    kept_free = 80e9 - WEIGHTS_B - SLOTS * KV_B    # on each GPU, as in the 8B example
    room = GPUS * (80e9 - kept_free) - WEIGHTS_70B
    return dict(request_bytes=per_request, requests_equal_to_weights=WEIGHTS_B / per_request,
                weights_ms=1e3 * WEIGHTS_B / HBM, request_ms=1e3 * per_request / HBM, full_ms=1e3 * full,
                prompt_ms=1e3 * prompt, full_ms_with_prompts=1e3 * (full + newcomers * prompt),
                four_gpus=dict(request_bytes=f["mean_context"] * KV_70B, requests_that_fit=room / f["mean_context"] / KV_70B,
                               weights_ms=1e3 * WEIGHTS_70B / GPUS / HBM,
                               kv_ms_of_64=1e3 * 64 * PROFILE_CONTEXT * KV_70B / GPUS / HBM))


def typical_start(answers, table, whole):
    """Where to cut the figure's two minutes: the start whose share of useful seats is nearest the whole trace's."""
    def miss(s):
        off = 0
        for seats in SEATS:
            t, i, used, area = 0.0, s, 0.0, 0.0
            while t < WINDOW_S:
                b = answers[i:i + seats]
                i += seats
                used += sum(b)
                area += max(b) * seats
                t += max(b) * table[seats]
            off = max(off, abs(used / area - whole[seats]))
        return off
    return min(range(0, len(answers) - SHOWN, 50), key=miss)


def check():
    # Answers of 4, 8 and 4 tokens, two seats: 4 passes with both, 4 with one done, then the third alone.
    pairs, one = [(10, 4), (10, 8), (10, 4)], lambda size, context: 1.0
    spans = {}
    for name, deleted in VARIANTS.items():
        ends, queue = {}, deque(Request(i, p, d) for i, (p, d) in enumerate(pairs))
        clock = 0

        def step(batch):
            nonlocal clock
            clock += 1
            for r in batch:
                r.left -= 1
                r.done = r.left <= 0
                if r.left == 0:
                    ends[r.id] = clock
        loop(deleted)(queue, 2, step)
        spans[name] = [ends[i] for i in range(3)]
    assert spans == dict(printed=[4, 8, 12], join=[4, 8, 12], leave=[4, 8, 12], both=[4, 8, 8]), spans
    # Nobody waits at first: answers of 10 tokens, then 5 for a request that comes during pass 1. Only joining helps it.
    ends = {}
    for name, deleted in VARIANTS.items():
        queue, clock = deque([Request(0, 10, 10)]), 0

        def step(batch):
            nonlocal clock
            clock += 1
            for r in batch:
                r.left -= 1
                r.done = r.left <= 0
                if r.id == 1 and r.left == 0:
                    ends[name] = clock
            if clock == 1:
                queue.append(Request(1, 10, 5))
        loop(deleted)(queue, 2, step)
    assert ends == dict(printed=15, join=6, leave=15, both=6), ends
    r = run(loop(()), pairs, 2, [one])
    assert (r["passes"], r["tokens"], r["computed"]) == (8, 12, 16), r
    # The lecture's example: prompts of 1K, answers uniform on 0 to 4K, 512K tokens of cache.
    lecture = fits([(1024, d) for d in range(4097)], 512 * 1024)
    assert (round(lecture["weighted"]), round(lecture["plain"])) == (219, 256), lecture
    assert 2650 < lecture["mean_answer_in_batch"] / 1.024 < 2680, lecture   # 2.7K, against 2K for all requests
    print("ok")


def main(work, through_loop=False):
    pairs = [(int(r["ContextTokens"]), int(r["GeneratedTokens"])) for r in fetch("trace", work)]
    rows = fetch("perf", work)
    points = h100(rows)
    cm = json.loads((HERE / "cost_model.json").read_text())
    dense, k = cm["dense_s"], cm["k_s_per_token"]
    table = between(points)
    prices = [lambda size, context: table[size], lambda size, context: dense[size - 1] + k * context]
    out = dict(requests=len(pairs), h100_ms={b: s * 1e3 for b, s in sorted(points.items())}, runs={})
    for seats in SEATS:
        longest = [max(d for _, d in pairs[i:i + seats]) for i in range(0, len(pairs) - seats + 1, seats)]
        for name, deleted in VARIANTS.items():
            r = count(name, pairs, seats, prices)
            some = pairs if through_loop else pairs[:2000]
            assert same(run(loop(deleted), some, seats, prices), count(name, some, seats, prices)), (seats, name)
            out["runs"][f"{seats} {name}"] = dict(
                passes=r["passes"], tokens=r["tokens"], used=r["tokens"] / (r["passes"] * seats),
                mean_longest=sum(longest) / len(longest),
                h100_tokens_per_s=r["tokens"] / r["seconds"][0], cpu_tokens_per_s=r["tokens"] / r["seconds"][1],
                h100_pass_ms=1e3 * r["seconds"][0] / r["passes"], cpu_pass_ms=1e3 * r["seconds"][1] / r["passes"])
            print(seats, name, {a: round(b, 3) for a, b in out["runs"][f"{seats} {name}"].items()}, flush=True)
    out["prompts"] = with_prompts(pairs, reading(rows, pairs), points, out["runs"])
    f = out["fits"] = fits(pairs, SLOTS)
    out["floor"] = floors(f)
    out["cpu_context_ms_per_request"] = 1e3 * k * f["mean_context"]
    out["max_answer"] = max(d for _, d in pairs)
    print(json.dumps({a: out[a] for a in ("prompts", "fits", "floor", "cpu_context_ms_per_request", "h100_ms", "max_answer")}, indent=1))
    (HERE / "replay.json").write_text(json.dumps(out, indent=1) + "\n")

    figure(pairs, table, out["runs"])


def figure(pairs, table, runs):
    """The stretch of the trace the figure draws, and what serve.py makes of that stretch, for the port's test."""
    answers = [d for _, d in pairs]
    start = typical_start(answers, table, {s: runs[f"{s} printed"]["used"] for s in SEATS})
    part, ms = pairs[start:start + SHOWN], [round(x * 1e3, 3) for x in table[1:]]
    slice_ = {}
    for seats in SEATS:
        for name, deleted in VARIANTS.items():
            r = run(loop(deleted), part, seats, [lambda size, context: ms[size - 1] / 1e3])
            slice_[f"{seats} {name}"] = [r["passes"], r["tokens"], round(r["seconds"][0], 6)]
    FIGURE.parent.mkdir(parents=True, exist_ok=True)
    FIGURE.write_text(json.dumps(dict(
        start=start, answers=[d for _, d in part], ms=ms,
        whole={key: [round(r["used"], 4), round(r["h100_tokens_per_s"], 1)] for key, r in runs.items()}),
        separators=(",", ":")) + "\n")
    (FIGURE.parent / "replayed.json").write_text(json.dumps(slice_, indent=1) + "\n")
    print("figure starts at request", start)


if __name__ == "__main__":
    check() if sys.argv[1:] == ["--check"] else main(sys.argv[1], "--loop" in sys.argv)
