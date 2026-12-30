import numpy as np

def part(scores, values):
    top = scores.max()
    weight = np.exp(scores - top)
    total = weight.sum()
    out = weight @ values / total
    return out, top + np.log(total)

def merge(a, b):
    (out_a, log_a), (out_b, log_b) = a, b
    log = np.logaddexp(log_a, log_b)
    out = (np.exp(log_a - log) * out_a
         + np.exp(log_b - log) * out_b)
    return out, log
