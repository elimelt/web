"""One scheduler and eight policies. Parts of this file are printed in the note."""
from dataclasses import dataclass


@dataclass(eq=False)
class Job:
    arrived: int
    size: int
    guess: int = 0
    age: int = 0
    done: int = 0


def run(jobs, rank):
    line, ran, now = [], [], 0
    while jobs or line or ran:
        line += [j for j in jobs if j.arrived == now] + ran
        jobs = [j for j in jobs if j.arrived > now]
        ran, now = [], now + 1
        if line:
            # a tie goes to the front of the line
            job = min(line, key=rank)
            line.remove(job)
            job.age += 1
            if job.age == job.size:
                job.done = now
            else:
                ran = [job]


def level(age):
    queue, allowance = 0, 1
    while age >= allowance:
        age -= allowance
        queue += 1
        allowance *= 2
    return queue


RANK = {
    "FIFO": lambda j: -j.age,
    "SJF":  lambda j: (-j.age, j.size),
    "RR":   lambda j: 0,
    "FB":   lambda j: j.age,
    "MLFQ": lambda j: level(j.age),
    "SRPT": lambda j: j.size - j.age,
    "guessed": lambda j: j.guess - j.age,
    "bounce":  lambda j: min(abs(j.guess - j.age), j.guess),
}
