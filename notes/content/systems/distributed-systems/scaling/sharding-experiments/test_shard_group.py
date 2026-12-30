"""Runs shard 7 from group 1 to group 2 in every order the messages allow.

    python3 test_shard_group.py

A client puts x = 1, then x = 2, each until some group answers ok, trying the
other group after every "ask again". Meanwhile the move is carried out: "give"
enters group 1's log, and its answer enters group 2's log as "take", twice,
because whoever sends it may not hear the first answer. A put reaches a group
at one step and enters its log at a later one. The search visits every order
of these steps. At the end group 2 must hold the last value answered.
Runs in which one put is refused five times are left out.

Three rules are run: the printed Replica, one that looks at who owns the shard
only when the request arrives, and one that installs every "take" it sees.
"""

import copy

from shard_group import Replica


class OnArrival(Replica):
    """Refuses nothing in the log: a put that got in is carried out."""

    def put(self, shard, key, value):
        # A put for a shard already given away changes the copy left here.
        home = self.data.get(shard)
        if home is None:
            home = next((kept for (s, _), kept in self.sent.items() if s == shard), {})
        home[key] = value
        return "ok"

    def give(self, shard, version):
        return dict(super().give(shard, version))


class EveryTake(Replica):
    def take(self, shard, version, kept):
        self.data[shard] = dict(kept)


SHARD, LAST = 7, 2


def orders(rule, check_first):
    """Every maximal run; yields True where the last acknowledged put survives."""
    # client: (value, group, None or "in flight"); move: 0 give, 1 take, 2 take again, 3 done
    start = ([rule([SHARD]), rule([])], (1, 0, None), 0, None)
    stack = [(start, 0)]
    while stack:
        (groups, client, move, contents), asked = stack.pop()
        moves = []
        value, at, flight = client
        if value <= LAST:
            if flight is None:
                g = groups[at]
                if check_first and SHARD not in g.data:
                    if asked < 4:
                        moves.append(((groups, (value, 1 - at, None), move, contents), asked + 1))
                else:
                    moves.append(((groups, (value, at, "in flight"), move, contents), asked))
            else:
                gs = copy.deepcopy(groups)
                if gs[at].put(SHARD, "x", value) == "ok":
                    moves.append(((gs, (value + 1, at, None), move, contents), 0))
                elif asked < 4:
                    moves.append(((gs, (value, 1 - at, None), move, contents), asked + 1))
        if move == 0:
            gs = copy.deepcopy(groups)
            got = copy.deepcopy(gs[0].give(SHARD, 1))
            moves.append(((gs, client, 1, got), asked))
        elif move < 3:
            gs = copy.deepcopy(groups)
            gs[1].take(SHARD, 1, contents)
            moves.append(((gs, client, move + 1, contents), asked))
        if moves:
            stack.extend(moves)
        elif value > LAST:
            yield groups[1].data[SHARD].get("x") == LAST


def count(rule, check_first=False):
    seen = list(orders(rule, check_first))
    return len(seen), seen.count(False)


if __name__ == "__main__":
    n, lost = count(Replica)
    print("as printed:             ", n, "orders,", lost, "lose the last put")
    assert lost == 0 and n > 100
    n, lost = count(OnArrival, check_first=True)
    print("checked on arrival only:", n, "orders,", lost, "lose the last put")
    assert lost > 0
    # A repeated "give" sends what the first one did, and a shard can come back.
    a, b = Replica([7]), Replica([])
    a.put(7, "x", 1)
    b.take(7, 1, a.give(7, 1))
    b.put(7, "x", 2)
    assert a.give(7, 1) == {"x": 1} and a.put(7, "x", 3) == "ask again"
    a.take(7, 2, b.give(7, 2))
    a.put(7, "x", 4)
    b.take(7, 1, {"x": 1})
    assert a.give(7, 1) == {"x": 1}
    assert a.data[7] == {"x": 4} and 7 not in b.data
    n, lost = count(EveryTake)
    print("every take installed:   ", n, "orders,", lost, "lose the last put")
    assert lost > 0
