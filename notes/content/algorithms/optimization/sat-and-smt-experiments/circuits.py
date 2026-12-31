"""Circuits as clauses. Every gate gets a variable, and clauses that say that
the variable equals the gate's output (Tseitin's translation). A number is a
list of literals, lowest bit first."""


class Circuit:
    def __init__(self):
        self.n, self.clauses = 0, []
        self.one = self.new()
        self.clauses.append([self.one])

    def new(self):
        self.n += 1
        return self.n

    def number(self, bits):
        return [self.new() for _ in range(bits)]

    def constant(self, value, bits):
        return [self.one if value >> i & 1 else -self.one for i in range(bits)]

    def both(self, a, b):  # z = a AND b
        z = self.new()
        self.clauses += [[-z, a], [-z, b], [z, -a, -b]]
        return z

    def either(self, a, b):
        return -self.both(-a, -b)

    def differ(self, a, b):  # z = a XOR b
        z = self.new()
        self.clauses += [[-z, a, b], [-z, -a, -b], [z, -a, b], [z, a, -b]]
        return z

    def add(self, x, y, carry=None):
        """x + y as a ripple-carry adder. Returns the sum and the last carry."""
        c, out = carry or -self.one, []
        for a, b in zip(x, y):
            p = self.differ(a, b)
            out.append(self.differ(p, c))
            c = self.either(self.both(a, b), self.both(p, c))
        return out, c

    def sub(self, x, y):
        return self.add(x, [-b for b in y], self.one)[0]

    def times(self, x, y):
        total = self.constant(0, len(x))
        for i, b in enumerate(y):
            row = self.constant(0, i) + [self.both(a, b) for a in x[: len(x) - i]]
            total = self.add(total, row)[0]
        return total

    def below(self, x, y):
        """x < y for unsigned numbers: x - y borrows."""
        return -self.add(x, [-b for b in y], self.one)[1]

    def below_signed(self, x, y):
        """In two's complement, flipping the sign bits gives the unsigned order."""
        return self.below(x[:-1] + [-x[-1]], y[:-1] + [-y[-1]])

    def unequal(self, x, y):
        z = -self.one
        for a, b in zip(x, y):
            z = self.either(z, self.differ(a, b))
        return z

    def require(self, l):
        self.clauses.append([l])


def value(solver, x, signed=False):
    n = sum(solver.true(l) << i for i, l in enumerate(x))
    return n - (1 << len(x)) if signed and solver.true(x[-1]) else n
