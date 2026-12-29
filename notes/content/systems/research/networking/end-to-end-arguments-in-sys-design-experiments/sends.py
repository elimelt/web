"""How often each packet is sent when some are lost, by who repairs the loss."""

import random

LINKS = 10


def ends(p, links=LINKS):
    """The ends repair: a packet has to cross every link in one go."""
    return 1 / (1 - p) ** links


def each_link(p):
    """Every link repairs its own losses."""
    return 1 / (1 - p)


def whole_file(p, packets):
    """The ends repair, and send the whole file again."""
    return 1 / (1 - p) ** packets


def simulated(p, links, rounds, rng):
    """Sends by the source until one copy has crossed all links."""
    sent = 0
    for _ in range(rounds):
        while True:
            sent += 1
            if all(rng.random() >= p for _ in range(links)):
                break
    return sent / rounds


if __name__ == "__main__":
    print(f"whole file, 1,000 packets, 1% lost: {whole_file(0.01, 1000):,.0f}")
    rng = random.Random(1984)
    print("lost per link  ends  each link  ends, simulated")
    for p in (0.001, 0.01, 0.1, 0.3):
        print(f"{p:13.1%} {ends(p):6.2f} {each_link(p):6.3f} {simulated(p, LINKS, 20_000, rng):10.2f}")
