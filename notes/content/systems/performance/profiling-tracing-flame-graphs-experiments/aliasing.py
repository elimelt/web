"""Lockstep sampling: a periodic workload sampled at a rate that divides its period, or not.

    python aliasing.py RATE_HZ SECONDS OFFSET_MS   # in-process periodic sampler (setitimer ITIMER_REAL),
                                                   # armed OFFSET_MS into a 10 ms period
    python aliasing.py 0 SECONDS                   # no in-process sampler (to be sampled by py-spy)

The workload runs on a 10 ms wall-clock grid (time.monotonic): phase_a() for the first 2 ms
of every period and phase_b() for the remaining 8 ms, so phase_a holds 20% of wall time.
The in-process sampler is armed OFFSET_MS after the start of a period, fires every 1/RATE s
at a fixed period, and records which phase function is on the stack (or "other" when the
signal arrives in the loop between them). Prints the share of samples that landed in phase_a.
"""
import signal
import sys
import time

PERIOD = 0.010
A_LEN = 0.002


def phase_a(t_end):
    x = 0
    while time.monotonic() < t_end:
        x += 1
    return x


def phase_b(t_end):
    x = 0
    while time.monotonic() < t_end:
        x += 1
    return x


def main():
    rate = float(sys.argv[1])
    seconds = float(sys.argv[2]) if len(sys.argv) > 2 else 5.0
    offset = float(sys.argv[3]) / 1000 if len(sys.argv) > 3 else 0.0
    hits = {"phase_a": 0, "phase_b": 0, "other": 0}

    def on_alarm(signum, frame):
        while frame is not None:
            name = frame.f_code.co_name
            if name in hits:
                hits[name] += 1
                return
            frame = frame.f_back
        hits["other"] += 1

    start = (time.monotonic() // PERIOD + 1) * PERIOD
    while time.monotonic() < start:
        pass
    if rate > 0:
        signal.signal(signal.SIGALRM, on_alarm)
        arm = start + offset
        while time.monotonic() < arm:  # the workload has not started yet; wait to arm
            pass
        signal.setitimer(signal.ITIMER_REAL, 1 / rate, 1 / rate)
        # the first sample fires 1/RATE s later, at phase OFFSET_MS of a later period
    k = 0
    while start + k * PERIOD < start + seconds:
        t0 = start + k * PERIOD
        phase_a(t0 + A_LEN)
        phase_b(t0 + PERIOD)
        k += 1
    if rate > 0:
        signal.setitimer(signal.ITIMER_REAL, 0, 0)
        n = hits["phase_a"] + hits["phase_b"]
        allsamples = n + hits["other"]
        print(f"rate={rate:g} offset_ms={offset * 1000:g} samples={allsamples} phase_a={hits['phase_a']} other={hits['other']} phase_a_share={hits['phase_a'] / allsamples:.4f}")
    else:
        print(f"rate=0 periods={k}")


if __name__ == "__main__":
    main()
