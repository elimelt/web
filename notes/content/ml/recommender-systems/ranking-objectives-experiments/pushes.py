"""The push RankNet and LambdaRank give each score of one list."""

from math import exp, log2


def pushes(scores, grades, by_ndcg):
    docs = range(len(scores))
    # On a tie the lower grade goes first.
    order = sorted(docs, key=lambda i: (-scores[i], grades[i]))
    worth = [1 / log2(order.index(i) + 2) for i in docs]
    gain = [2**g - 1 for g in grades]
    best = sum(g / log2(k + 2) for k, g in
               enumerate(sorted(gain, reverse=True)))
    push = [0.0] * len(scores)
    for i in docs:
        for j in docs:
            if grades[i] <= grades[j]:
                continue  # i must belong above j
            size = 1 / (1 + exp(scores[i] - scores[j]))
            if by_ndcg:
                swap = (gain[i] - gain[j]) * (worth[i] - worth[j])
                size *= abs(swap) / best
            push[i] += size
            push[j] -= size
    return push
