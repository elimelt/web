class Stale(Exception):
    pass


class Store:
    def __init__(self, value):
        self.value = value
        self.highest = 0

    def check(self, token):
        if token < self.highest:
            raise Stale(self.highest)
        self.highest = token

    def read(self, token):
        self.check(token)
        return self.value

    def write(self, token, value):
        self.check(token)
        self.value = value
