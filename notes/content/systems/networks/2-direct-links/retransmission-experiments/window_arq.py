"""Both ends of a sliding-window link, one class each.

With window 1 at both ends this is stop-and-wait, with window 1
at the receiver Go-Back-N, with equal windows Selective Repeat.
search.py plays the link between them and looks for wrong data.
"""


class Receiver:
    def __init__(self, numbers, window):
        # 2 different numbers for one bit, 8 for three
        self.numbers = numbers
        self.window = window
        self.expected = 0
        self.held = {}
        self.delivered = []

    def on_frame(self, number, data):
        # Which place that I am waiting for has this number?
        for ahead in range(self.window):
            place = self.expected + ahead
            if place % self.numbers == number:
                self.held[place] = data
                break
        while self.expected in self.held:
            data = self.held.pop(self.expected)
            self.delivered.append(data)
            self.expected += 1
        # ACK the last frame that arrived with none missing.
        return (self.expected - 1) % self.numbers


class Sender:
    def __init__(self, numbers, window, go_back):
        self.numbers = numbers
        self.window = window
        self.go_back = go_back
        self.base = 0  # oldest frame without an ACK
        self.next = 0  # first frame not sent yet

    def new_frames(self):
        """Places to send now: whatever the window still allows."""
        first, self.next = self.next, max(self.next, self.base + self.window)
        return range(first, self.next)

    def on_ack(self, number):
        # An ACK covers its own frame and all before it.
        for place in range(self.base, self.next):
            if place % self.numbers == number:
                self.base = place + 1
                break

    def on_timer(self):
        """Places to send again."""
        last = self.next if self.go_back else min(self.base + 1, self.next)
        return range(self.base, last)
