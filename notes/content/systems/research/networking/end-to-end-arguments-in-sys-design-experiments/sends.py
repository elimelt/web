"""How many crossings (one packet on one link) it takes to bring a packet over
ten links that lose some, by who repairs the loss."""

import random

LINKS = 10


def ends(p, links=LINKS):
    """The ends repair: a copy starts again at the first link, and never reaches
    the links behind the one that loses it."""
    per_try = sum((1 - p) ** i for i in range(links))
    return per_try / (1 - p) ** links


def each_link(p, links=LINKS):
    """Every link repairs its own losses."""
    return links / (1 - p)


def whole_file(p, packets):
    """The ends repair, and send the whole file again."""
    return 1 / (1 - p) ** packets


def simulated(p, links, rounds, rng):
    """Crossings until one copy has got over all links, per packet."""
    crossed = 0
    for _ in range(rounds):
        at = 0
        while at < links:
            crossed += 1
            at = at + 1 if rng.random() >= p else 0
    return crossed / rounds


if __name__ == "__main__":
    print(f"whole file, 1,000 packets, 1% lost: {whole_file(0.01, 1000):,.0f}")
    rng = random.Random(1984)
    print("lost per link  ends  each link  saved  ends, simulated")
    for p in (0.001, 0.01, 0.1, 0.3):
        e, l = ends(p), each_link(p)
        print(f"{p:13.1%} {e:6.2f} {l:9.2f} {1 - l / e:6.1%} {simulated(p, LINKS, 50_000, rng):10.2f}")
