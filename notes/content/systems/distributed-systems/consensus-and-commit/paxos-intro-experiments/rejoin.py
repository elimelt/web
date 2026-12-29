"""A server that lost its disk, and the rule that it may vote again once it has
watched one whole decision that began after it came back (Paxos Made Live, 5.1).
Two slots, three machines, the Server and pick of paxos.py. The trace follows
Michael et al., "Recovering Shared Objects Without Stable Storage" (extended
version, appendix B.2, figure 3): the rule loses a decided value.

   python3 rejoin.py
"""
from paxos import Server, pick


class Machine:
    """One Server a slot. A question is asked for all slots at once."""

    def __init__(self):
        self.slots = [Server(), Server()]

    def prepare(self, ballot):
        return [s.prepare(ballot) for s in self.slots]

    def accept(self, ballot, slot, value):
        return self.slots[slot].accept(ballot, value)


a, b, c = Machine(), Machine(), Machine()
assert all(b.prepare(4)) and all(c.prepare(4))  # ballot 4 has its majority

late = a.prepare(5)  # A promises ballot 5; the reply is slow
a = Machine()  # A loses its disk, and only watches from here on

# One whole decision, started after A came back, and A learns it.
assert b.accept(4, 1, "x") and c.accept(4, 1, "x")
a.slots[1].accepted = (4, "x")

# So A may vote again. It would have refused ballot 4, had it remembered.
first = [a.accept(4, 0, "Ada"), b.accept(4, 0, "Ada")]

# Ballot 5 gets A's old reply and C's answer: both say "nobody" in slot 0.
offer = pick([late[0], c.prepare(5)[0]], "Bo")
second = [a.accept(5, 0, offer), c.accept(5, 0, offer)]

assert first == second == [True, True] and offer == "Bo"
print("slot 0: Ada accepted by A and B in ballot 4, Bo by A and C in ballot 5")
