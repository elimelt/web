"""Corpus BLEU as sacreBLEU computes it (13a tokenizer, exponential smoothing).

Written so that the page's figures can be rebuilt without sacreBLEU.
dots.py checks it against every score in summary.json, which sacreBLEU made.
"""
import math, re
from collections import Counter

RULES = [(re.compile(a), b) for a, b in [
    (r"([\{-\~\[-\` -\&\(-\+\:-\@\/])", r" \1 "),
    (r"([^0-9])([\.,])", r"\1 \2 "),
    (r"([\.,])([^0-9])", r" \1 \2"),
    (r"([0-9])(-)", r"\1 \2 ")]]


def tokens(text):
    for old, new in (("<skipped>", ""), ("-\n", ""), ("\n", " "),
                     ("&quot;", '"'), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">")):
        text = text.replace(old, new)
    text = f" {text} "
    for pattern, new in RULES:
        text = pattern.sub(new, text)
    return text.split()


def stats(hyp, ref):
    """[hyp length, ref length, matches and candidates for n = 1 to 4]"""
    out = [len(hyp), len(ref)]
    for n in range(1, 5):
        h = Counter(tuple(hyp[i:i + n]) for i in range(len(hyp) - n + 1))
        r = Counter(tuple(ref[i:i + n]) for i in range(len(ref) - n + 1))
        out += [sum((h & r).values()), max(len(hyp) - n + 1, 0)]
    return out


def bleu(total):
    if not all(total[i] for i in (2, 4, 6, 8)):
        return 0.0
    short = min(0.0, 1 - total[1] / total[0])
    return 100 * math.exp(short + sum(
        math.log(total[2 * n] / total[2 * n + 1]) for n in range(1, 5)) / 4)
