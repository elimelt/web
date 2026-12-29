import random

def simulate(pick, workers=16, jobs=1_000_000, seed=1):
    rng = random.Random(seed)
    free_at = [0.0] * workers
    now, times = 0.0, []
    for _ in range(jobs):
        now += rng.expovariate(12.85)
        took = 40 if rng.random() < 0.005 else 0.8
        w = pick(rng, free_at)
        start = max(now, free_at[w])
        free_at[w] = start + took
        times.append(free_at[w] - now)
    times.sort()
    return times[jobs // 2], times[jobs * 99 // 100]

def own_queues(rng, free_at):
    return rng.randrange(len(free_at))

def one_queue(rng, free_at):
    return free_at.index(min(free_at))

if __name__ == "__main__":
    print("own queues: median %.1f, p99 %.1f" % simulate(own_queues))
    print("one queue:  median %.1f, p99 %.1f" % simulate(one_queue))
