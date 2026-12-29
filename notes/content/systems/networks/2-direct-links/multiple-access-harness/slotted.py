from random import random, randrange


class SharedCount:
    """Every station hears every slot, so all agree."""
    count = 1

    def sends(self):
        return random() < 1 / self.count

    def heard(self, collision):
        step = 1.76 if collision else -0.63
        self.count = max(1, self.count + step)


class Backoff:
    """A station learns only what became of its frame."""
    tries = wait = 0

    def sends(self):
        return self.wait == 0

    def missed(self, sent):
        if sent:
            self.tries += 1
            window = 2 ** min(self.tries, 10)
            self.wait = randrange(window)
        else:
            self.wait -= 1
