"""An editor beside two compilers under stride, all with equal tickets unless told otherwise.
Simulated: 1 ms of work arrives for the editor every 10 ms, the compilers are always ready, part turns are charged in part,
and a task that slept comes back at the distance from the clock at which it left. Run: python3 editor.py"""
from fractions import Fraction as F


def editor(turn, tickets=1, until=20000):
    """turn: length of a full turn in ms. Returns the editor's share and its mean time to finish 1 ms of work."""
    time, clock, distance = F(0), F(0), F(1, tickets)
    due, held = {"x": F(1), "y": F(1)}, {"x": 1, "y": 1}
    arrived, press, work, got, took = [], F(0), F(0), F(0), []
    while time < until:
        while press <= time:
            arrived.append(press)
            work += 1
            press += 10
        if "editor" not in due:
            if work:
                held["editor"], due["editor"] = tickets, clock + distance
        task = min(due, key=lambda t: (due[t], t))
        ran = min(F(turn), work) if task == "editor" else F(turn)
        time += ran
        clock += ran / turn / sum(held.values())
        due[task] += ran / turn / held[task]
        if task == "editor":
            work, got = work - ran, got + ran
            while arrived and work <= len(arrived) - 1:
                took.append(time - arrived.pop(0))
            if not work:
                distance = due.pop("editor") - clock
                del held["editor"]
    return float(got / time), float(sum(took) / len(took))


if __name__ == "__main__":
    for turn in (F(1, 4), F(1), F(10)):
        print(f"turns of {float(turn):5} ms: share {editor(turn)[0]:.3f}, {editor(turn)[1]:.2f} ms for 1 ms of work")
