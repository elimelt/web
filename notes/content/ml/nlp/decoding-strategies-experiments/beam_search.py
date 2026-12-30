def beam_search(model, width, limit, score):
    """model(text): {token: log probability}"""
    beam, done = [((), 0.0)], []
    ended = lambda s: s[0][-1] == "</s>"
    for _ in range(limit):
        steps = [
            (text + (token,), total + logp)
            for text, total in beam
            for token, logp in model(text).items()
        ]
        steps.sort(key=lambda s: -s[1])
        done += filter(ended, steps[:width])
        if len(done) >= width:
            break
        going = [s for s in steps if not ended(s)]
        beam = going[:width]
    return max(done, key=score, default=None)


def total(s):
    return s[1]


def per_token(s):
    return s[1] / len(s[0])
