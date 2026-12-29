def most_valuable(jobs):
    jobs = sorted(jobs, key=lambda job: job[1])
    pins = []
    for start, finish, value in jobs:
        paid = sum(p for at, p, _ in pins if at > start)
        if paid < value:
            pins.append((finish, value - paid, start))
    S, free = [], float("inf")
    for finish, _, start in reversed(pins):
        if finish <= free:
            S.append((start, finish))
            free = start
    return S
