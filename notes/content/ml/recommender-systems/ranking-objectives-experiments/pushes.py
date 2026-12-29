"""The push RankNet and LambdaRank give each score of one list."""

from math import exp, log2


def pushes(scores, grades, by_ndcg):
    first = sorted(scores, reverse=True)
    place = [first.index(s) + 1 for s in scores]
    gain = [2**g - 1 for g in grades]
    best = sum(g / log2(k + 2) for k, g in
               enumerate(sorted(gain, reverse=True)))
    push = [0.0] * len(scores)
    for i in range(len(scores)):
        for j in range(len(scores)):
            if grades[i] <= grades[j]:
                continue  # only pairs where i belongs above j
            force = 1 / (1 + exp(scores[i] - scores[j]))
            if by_ndcg:
                swap = (gain[i] - gain[j]) * (
                    1 / log2(place[i] + 1) - 1 / log2(place[j] + 1))
                force *= abs(swap) / best
            push[i] += force
            push[j] -= force
    return push
