import random

def p99(pick, jobs=1_000_000, seed=1):
    rng = random.Random(seed)
    free_at = [0.0] * 16
    now, times = 0.0, []
    for _ in range(jobs):
        now += rng.expovariate(12.85)
        big = rng.random() < 0.005
        work = 40 if big else 0.8
        w = pick(rng, free_at)
        start = max(now, free_at[w])
        free_at[w] = start + work
        times.append(free_at[w] - now)
    return sorted(times)[jobs * 99 // 100]

def own_queues(rng, free_at):
    return rng.randrange(16)

def one_queue(rng, free_at):
    return free_at.index(min(free_at))

print(round(p99(own_queues), 1))  # 122.0
print(round(p99(one_queue), 1))   # 4.5
