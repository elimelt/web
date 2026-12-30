"""Iteration-level simulator of one LLM serving instance.

Each call to `simulate` replays a list of requests (arrival time in seconds,
prompt tokens, output tokens) through one scheduling policy and returns, for
every request, its arrival, first-token and finish times, plus every gap
between consecutive output tokens.

The per-iteration cost comes from `CostModel`, built from the medians of
Splitwise's published profiling runs (see measure.py). The simulator has no
other notion of time: an iteration's duration is a function of how many
prompt tokens and how many decoding requests it carries and, with
`look_back`, of how much of each prompt was read in earlier iterations.

Policies (see POLICIES):
  static      request-level batching: when the instance is idle, take up to
              MAX_SEQS waiting requests, prefill them, decode until the last
              one finishes; finished requests keep their slot.
  fcfs        continuous batching, vLLM v0 style: an iteration either
              prefills newly admitted requests (decodes pause) or decodes
              every running request.
  sjf         as fcfs, but the waiting queue is ordered by output length
              (oracle, or a noisy prediction supplied by the caller).
  mixed       continuous batching, Orca style: new prompts are prefilled
              whole in the same iteration as the running decodes.
  chunked     Sarathi-Serve style: every iteration carries all running
              decodes plus prefill chunks up to a token budget.

`shortest=True` orders the queue by output length under any policy but
static, and `limit` puts whoever has waited longer than that many seconds
ahead of all others, oldest first.
"""

from bisect import bisect_right

MAX_SEQS = 64          # largest batch Splitwise profiled; no decode extrapolation
MAX_BATCH_TOKENS = 8192  # prefill tokens per iteration for unchunked policies
MIXED_FACTOR = 1.1     # SplitwiseSim's multiplier for a mixed prefill+decode batch


class Interp:
    """Piecewise-linear interpolation with linear extrapolation at both ends,
    as scipy.interpolate.interp1d(fill_value="extrapolate") does."""

    def __init__(self, xs, ys):
        self.xs, self.ys = list(xs), list(ys)

    def __call__(self, x):
        xs, ys = self.xs, self.ys
        i = bisect_right(xs, x) - 1
        i = min(max(i, 0), len(xs) - 2)
        x0, x1, y0, y1 = xs[i], xs[i + 1], ys[i], ys[i + 1]
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0)


class CostModel:
    """Iteration time in seconds.

    prefill: {batch_tokens: ms} for prefill-only iterations.
    decode:  {batch_size: ms} for decode-only iterations.
    look_back: seconds per pair of a token read now and a token of the same
    prompt read earlier, which attention has to compare. 0 leaves it out.
    """

    def __init__(self, prefill, decode, look_back=0.0):
        self.look_back = look_back
        p = sorted((int(k), v) for k, v in prefill.items())
        d = sorted((int(k), v) for k, v in decode.items())
        self.pf = Interp([k for k, _ in p], [v / 1000 for _, v in p])
        self.dec = Interp([k for k, _ in d], [v / 1000 for _, v in d])

    def iteration(self, prefill_tokens, decodes, pairs=0):
        if prefill_tokens == 0:
            return self.dec(decodes)
        if decodes == 0:
            return self.pf(prefill_tokens) + self.look_back * pairs
        return max(self.dec(decodes), MIXED_FACTOR * (self.pf(prefill_tokens + decodes) + self.look_back * pairs))


def look_back(prefill):
    """The look_back at which four pieces of 1,024 tokens of one prompt take as
    long as the 4,096 tokens do in one iteration, so that cutting a prompt into
    those never saves time."""
    ms = {int(k): v for k, v in prefill.items()}
    pairs = 1024 * 1024 * (1 + 2 + 3)
    return (ms[4096] - 4 * ms[1024]) / pairs / 1000


class Req:
    __slots__ = ("i", "arr", "p", "o", "key", "done_p", "gen", "first", "finish", "last")

    def __init__(self, i, arr, p, o, key):
        self.i, self.arr, self.p, self.o, self.key = i, arr, p, max(o, 1), key
        self.done_p = 0     # prompt tokens prefilled so far
        self.gen = 0        # output tokens emitted so far
        self.first = None   # time of first output token
        self.finish = None
        self.last = None    # time of the latest output token


def simulate(reqs, policy, cost, chunk=512, keys=None, trace=None, shortest=False, limit=None):
    """reqs: list of (arrival_s, prompt, output), sorted by arrival.
    keys: optional per-request sort key for sjf (default: true output length).
    trace: optional list; each iteration appends (start, end, kind, [(req, tokens)]).
    Returns (records, gaps, busy): records[i] = (arr, first, finish, output),
    gaps = list of inter-token gaps in seconds, busy = seconds spent in iterations."""
    rs = [Req(i, a, p, o, (keys[i] if keys is not None else o)) for i, (a, p, o) in enumerate(reqs)]
    n = len(rs)
    t = 0.0
    nxt = 0
    waiting, running, gaps = [], [], []
    busy = 0.0

    def emit(r, now):
        if r.gen == 0:
            r.first = now
        else:
            gaps.append(now - r.last)
        r.last = now
        r.gen += 1
        if r.gen >= r.o:
            r.finish = now

    def order(w):
        if policy == "sjf" or shortest:
            w.sort(key=lambda r: (0, r.arr, r.i) if limit is not None and t - r.arr > limit else (1, r.key, r.arr, r.i))

    while nxt < n or waiting or running:
        while nxt < n and rs[nxt].arr <= t:
            waiting.append(rs[nxt])
            nxt += 1
        if not waiting and not running:
            t = rs[nxt].arr
            continue
        order(waiting)

        if policy == "static":
            if not running:
                batch = waiting[:MAX_SEQS]
                del waiting[:MAX_SEQS]
                # prefill in groups of at most MAX_BATCH_TOKENS prompt tokens
                group, tok = [], 0
                groups = []
                for r in batch:
                    if group and tok + r.p > MAX_BATCH_TOKENS:
                        groups.append(group)
                        group, tok = [], 0
                    group.append(r)
                    tok += r.p
                groups.append(group)
                for g in groups:
                    dt = cost.iteration(sum(r.p for r in g), 0)
                    if trace is not None:
                        trace.append((t, t + dt, "prefill", [(r.i, r.p) for r in g]))
                    t += dt
                    busy += dt
                    for r in g:
                        r.done_p = r.p
                        emit(r, t)
                running = batch
                continue
            # decode: every slot of the batch costs, finished or not
            live = [r for r in running if r.finish is None]
            if not live:
                running = []
                continue
            dt = cost.iteration(0, len(running))
            if trace is not None:
                trace.append((t, t + dt, "decode", [(r.i, 1) for r in live]))
            t += dt
            busy += dt
            for r in live:
                emit(r, t)
            continue

        if policy in ("fcfs", "sjf", "mixed"):
            admit, tok = [], 0
            for r in waiting:
                if len(running) + len(admit) >= MAX_SEQS or tok + r.p > MAX_BATCH_TOKENS:
                    break
                admit.append(r)
                tok += r.p
            if admit:
                ids = {id(r) for r in admit}
                waiting = [r for r in waiting if id(r) not in ids]
            decodes = running if (policy == "mixed" or not admit) else []
            dt = cost.iteration(tok, len(decodes))
            if trace is not None:
                kind = "mixed" if admit and decodes else ("prefill" if admit else "decode")
                trace.append((t, t + dt, kind, [(r.i, r.p) for r in admit] + [(r.i, 1) for r in decodes]))
            t += dt
            busy += dt
            for r in decodes:
                emit(r, t)
            for r in admit:
                r.done_p = r.p
                emit(r, t)
            running = [r for r in running if r.finish is None] + [r for r in admit if r.finish is None]
            continue

        if policy == "chunked":
            decodes = [r for r in running if r.done_p == r.p]
            budget = chunk - len(decodes)
            work = []
            for r in running:
                if r.done_p < r.p and budget > 0:
                    c = min(r.p - r.done_p, budget)
                    work.append((r, c))
                    budget -= c
            while waiting and len(running) < MAX_SEQS and budget > 0:
                r = waiting.pop(0)
                running.append(r)
                c = min(r.p, budget)
                work.append((r, c))
                budget -= c
            ptok = sum(c for _, c in work)
            dt = cost.iteration(ptok, len(decodes), sum(r.done_p * c for r, c in work))
            if trace is not None:
                kind = "mixed" if work and decodes else ("prefill" if work else "decode")
                trace.append((t, t + dt, kind, [(r.i, c) for r, c in work] + [(r.i, 1) for r in decodes]))
            t += dt
            busy += dt
            for r in decodes:
                emit(r, t)
            for r, c in work:
                r.done_p += c
                if r.done_p == r.p:
                    emit(r, t)
            running = [r for r in running if r.finish is None]
            continue

        raise ValueError(policy)

    return [(r.arr, r.first, r.finish, r.o) for r in rs], gaps, busy


POLICIES = ("static", "fcfs", "sjf", "mixed", "chunked")
