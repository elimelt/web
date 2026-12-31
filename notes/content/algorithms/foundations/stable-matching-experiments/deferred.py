def match(companies, students):
    """Both map a name to its list, favorite first."""
    place = {s: {c: i for i, c in enumerate(likes)}
             for s, likes in students.items()}
    to_ask = {c: iter(likes) for c, likes in companies.items()}
    waiting = list(companies)
    holds = {}  # student -> company

    while waiting:
        c = waiting.pop()
        s = next(to_ask[c], None)
        if s is None:
            continue  # refused by everyone
        if s not in holds:
            holds[s] = c
        elif place[s][c] < place[s][holds[s]]:
            waiting.append(holds[s])
            holds[s] = c  # a better offer
        else:
            waiting.append(c)
    return holds
