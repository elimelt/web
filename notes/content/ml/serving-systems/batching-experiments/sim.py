"""Reference simulator of a decode-only LLM server under static or continuous
batching, written independently of the figure's TypeScript model so the
figure's tests can compare the two.

An iteration with n requests in the batch whose KV caches hold S tokens in
total takes dense[n] + k * S seconds (dense[n] and k from cost_model.json),
and gives each request in the batch one more token.

static      Request-level batching (FasterTransformer, as described by Orca):
            when the server is free, it takes up to bmax waiting requests and
            runs them until the longest finishes. Finished requests stay in
            the batch and are still computed.
continuous  Iteration-level batching (Orca): before every iteration, waiting
            requests fill free slots up to bmax; a request leaves as soon as
            its last token is produced.

Prefill is not simulated: a request arrives with its prompt's p tokens of KV.
"""


def simulate(reqs, dense, k, policy, bmax):
    """reqs: list of (arrival_s, p, d), sorted by arrival. Returns per-request
    (first_token_s, finish_s) and the iteration log totals."""
    n = len(reqs)
    first = [None] * n
    finish = [None] * n
    gen = [0] * n
    t = 0.0
    nxt = 0                   # next request not yet admitted
    running = []
    busy = 0.0                # time with an iteration in progress
    useful_time = 0.0         # sum of (requests still producing tokens) * dt
    computed_time = 0.0       # sum of (requests computed) * dt
    done = 0
    while done < n:
        if not running:
            if nxt < n and reqs[nxt][0] > t:
                t = reqs[nxt][0]
            take = bmax
            while nxt < n and reqs[nxt][0] <= t and take > 0:
                running.append(nxt)
                nxt += 1
                take -= 1
        elif policy == "continuous":
            while nxt < n and reqs[nxt][0] <= t and len(running) < bmax:
                running.append(nxt)
                nxt += 1
        size = len(running)
        cached = sum(reqs[i][1] + gen[i] for i in running)
        dt = dense[size - 1] + k * cached
        t += dt
        active = 0
        for i in running:
            gen[i] += 1
            if gen[i] <= reqs[i][2]:
                active += 1
                if gen[i] == 1:
                    first[i] = t
                if gen[i] == reqs[i][2]:
                    finish[i] = t
                    done += 1
        busy += dt
        useful_time += active * dt
        computed_time += size * dt
        if policy == "continuous":
            running = [i for i in running if gen[i] < reqs[i][2]]
        elif all(gen[i] >= reqs[i][2] for i in running):
            running = []
    return first, finish, dict(busy=busy, useful=useful_time, computed=computed_time)


def metrics(reqs, dense, k, policy, bmax):
    first, finish, tot = simulate(reqs, dense, k, policy, bmax)
    waits = [first[i] - reqs[i][0] for i in range(len(reqs))]
    tpots = [(finish[i] - first[i]) / (reqs[i][2] - 1) for i in range(len(reqs)) if reqs[i][2] > 1]
    tokens = sum(r[2] for r in reqs)
    span = max(finish) - reqs[0][0]
    return dict(
        tokens_per_s=tokens / span,
        mean_wait_s=sum(waits) / len(waits),
        mean_tpot_s=sum(tpots) / len(tpots),
        useful_batch=tot["useful"] / tot["busy"],
        computed_batch=tot["computed"] / tot["busy"],
    )


def mulberry32(seed):
    """The figure's seeded generator (src/shared/random.ts), so the streams match."""
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def rand():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return rand


def poisson(lam, n, seed, pairs):
    """n requests at rate lam with (p, d) drawn from pairs, as the figure draws them."""
    import math
    rand = mulberry32(seed)
    reqs, t = [], 0.0
    for _ in range(n):
        t += -math.log(1 - rand()) / lam
        j = min(len(pairs) - 1, int(rand() * len(pairs)))
        reqs.append((t, pairs[j][0], pairs[j][1]))
    return reqs
