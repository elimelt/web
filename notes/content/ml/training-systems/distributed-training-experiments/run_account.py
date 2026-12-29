"""Every computed number in the note, from the published ones. No timing.

  python3 run_account.py
"""

import math
import random
import statistics

M = 1e6
PEAK = 989e12  # H100, dense BF16, FLOP/s
HOURS = 30.84 * M  # model card, Llama 3.1 405B
FLOPS = 3.8e25  # paper, Sec. 1
print("6 x parameters x tokens %.3g" % (6 * 405e9 * 15.6e12))
# FLOPS leaves out attention. Table 4's 400 TFLOP/s a GPU stands beside an MFU
# "(Chowdhery et al.)", a paper that counts attention, so it is added here:
# 12 x layers x width x context FLOPs a token (PaLM, Appendix B).
attention = 12 * 126 * 16384 * 8192
FLOPS *= 1 + attention / (6 * 405e9)
print("attention adds %.1f%%" % (100 * attention / (6 * 405e9)))
at_peak = FLOPS / PEAK / 3600
at_400 = FLOPS / 400e12 / 3600
print("M GPU-hours: at peak %.2f, at 400 TFLOP/s %.2f" % (at_peak / M, at_400 / M))
print("lost inside steps %.2f, around them %.2f (%.0f%%), all %.2f" % (
    (at_400 - at_peak) / M, (HOURS - at_400) / M, 100 - 100 * at_400 / HOURS, (HOURS - at_peak) / M))
for speed in (380, 400, 430):  # the three set-ups of Table 4
    left = HOURS - FLOPS / (speed * 1e12) / 3600
    print("all of it at %d TFLOP/s: %.1f left over, %.0f%%" % (speed, left / M, 100 * left / HOURS))
print("kernels at 0.55 of peak explain %.1f of the loss inside steps" % (at_peak * (1 / .55 - 1) / M))

# One gradient AllReduce of the 16,384-GPU configuration: 8 tensor x 16 pipeline x 128 data.
share = 405e9 / (8 * 16)
grad = 4 * share  # FP32
wire = 50e9
print("gradient %.1f GB; ring %.2f s, server %.0f s" % (
    grad / 1e9, 2 * 127 / 128 * grad / wire, 2 * 127 * grad / wire))
print("one step %.1f s" % (2048 * 8192 * (6 * 405e9 + attention) / (16384 * 400e12)))

# Expected slowest of N, step times normal with 2% spread.
rng = random.Random(0)
norm = statistics.NormalDist()
for n in (8, 1024, 16384):
    worst = statistics.mean(norm.inv_cdf(rng.random() ** (1 / n)) for _ in range(20000))
    print("slowest of %5d: %.1f%% longer" % (n, 2 * worst))
print("one GPU 10%% slower costs as much as %d of 16,384" % (16384 * .1))

# Saving every T minutes, C minutes a save, failures at random with mean gap mu.
mu = 54 * 1440 / 419
print("mean gap %.0f min = %.1f h" % (mu, mu / 60))
def lost(T, C):
    return 1 - T / (mu * (math.exp((T + C) / mu) - 1))
for C in (5 / 60, 1, 5):
    young = math.sqrt(2 * C * mu)
    best = min(range(10, 6000), key=lambda t: lost(t / 10, C)) / 10
    print("save %.2f min: Young %.1f, best %.1f, lost %.1f%%, sqrt(2C/mu) %.1f%%" % (
        C, young, best, 100 * lost(best, C), 100 * math.sqrt(2 * C / mu)))
for T in (2, 5, 19, 60, 240):
    print("every %3d min, 1 min a save: %.1f%% lost" % (T, 100 * lost(T, 1)))
print("10 min to restart: %.1f%%" % (100 * 10 / (mu + 10)))
print("C at which sqrt(2C/mu) = 10%%: %.2f min" % (.01 * mu / 2))
state = 405e9 * 12
print("state %.1f TB, %.1f s at 2 TB/s" % (state / 1e12, state / 2e12))
print("10%% of 54 days on 16,384: %.1fM GPU-hours" % (54 * 24 * 16384 * .1 / M))

# The 13B example.
flop = 6 * 13e9
peak = 64 * PEAK
print("13B at 203,000 tokens/s: %.1f%% MFU" % (100 * 2.03e5 * flop / peak))
for mfu, good in ((.25, .9), (.26, .9), (.25, .91), (.4, .9)):
    print("2T tokens at %.0f%% MFU, %.0f%% goodput: %.1f days" % (100 * mfu, 100 * good, 2e12 * flop / (peak * mfu * good) / 86400))
print("the formula for Llama 3 at 400/989 and 93%%: %.1f M GPU-hours" % (6 * 405e9 * 15.6e12 / (400e12 * .93) / 3600 / M))
