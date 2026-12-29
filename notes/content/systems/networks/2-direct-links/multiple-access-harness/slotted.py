from random import random, randrange


class SharedCount:
    """All hear how every slot ended, so all agree."""
    count = 1

    def sends(self):
        return random() < 1 / self.count

    def after_slot(self, collision):
        step = 1.76 if collision else -0.63
        self.count = max(1, self.count + step)


class Backoff:
    """A station learns only how its own tries ended."""
    tries = wait = 0

    def sends(self):
        return self.wait == 0

    def after_slot(self, i_collided):
        if i_collided:
            self.tries += 1
            window = 2 ** min(self.tries, 10)
            self.wait = randrange(window)
        else:
            self.wait -= 1
