def interval_scheduling(jobs):
    jobs = sorted(jobs, key=lambda job: job[1])
    last = float("-inf")
    S = []
    for start, finish in jobs:
        if start >= last:
            S.append((start, finish))
            last = finish
    return S
