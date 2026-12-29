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
at_peak = FLOPS / PEAK / 3600
at_400 = FLOPS / 400e12 / 3600
print("M GPU-hours: at peak %.2f, at 400 TFLOP/s %.2f" % (at_peak / M, at_400 / M))
print("lost inside steps %.2f, around them %.2f (%.0f%%), all %.2f" % (
    (at_400 - at_peak) / M, (HOURS - at_400) / M, 100 - 100 * at_400 / HOURS, (HOURS - at_peak) / M))
print("share of all paid FLOPs %.1f%%, days on 16,384 GPUs %.1f" % (
    100 * at_peak / HOURS, HOURS / 16384 / 24))
# Attention at 8,192 tokens adds 2.03e11 to 2.44e12 FLOPs a token (composing-parallelism).
with_attention = at_400 * (1 + 2.03e11 / 2.44e12)
print("with attention at 400: %.2f, left %.2f (%.1f%%)" % (
    with_attention / M, (HOURS - with_attention) / M, 100 - 100 * with_attention / HOURS))
print("kernels at 0.55 of peak: %.1f, so %.1f of the loss" % (at_peak / .55 / M, at_peak * (1 / .55 - 1) / M))

# One gradient AllReduce of the 16,384-GPU configuration: 8 tensor x 16 pipeline x 128 data.
share = 405e9 / (8 * 16)
grad = 4 * share  # FP32
wire = 50e9
print("gradient %.1f GB; ring %.2f s, server %.0f s" % (
    grad / 1e9, 2 * 127 / 128 * grad / wire, 2 * 127 * grad / wire))
print("one step %.1f s" % (2048 * 8192 * 6 * 405e9 / (16384 * 400e12)))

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
print("13B at 200,000 tokens/s: %.1f%% MFU; 40%% is %.0f tokens/s" % (100 * 2e5 * flop / peak, .4 * peak / flop))
for mfu in (.25, .4):
    print("2T tokens at %.0f%% MFU, 90%% of the time: %.0f days" % (100 * mfu, 2e12 * flop / (peak * mfu * .9) / 86400))
