MARKER = object()


class Process:
    def __init__(self, balance, inputs, outputs):
        self.balance = balance
        # who sends to me
        self.inputs = inputs
        # a queue for each receiver
        self.outputs = outputs
        self.saved = None
        self.awaited = set()

    def record(self):
        if self.saved is not None:
            return
        self.saved = self.balance
        self.lists = {
            who: [] for who in self.inputs
        }
        self.awaited = set(self.inputs)
        for queue in self.outputs.values():
            queue.append(MARKER)

    def pay(self, who, amount):
        self.balance -= amount
        self.outputs[who].append(amount)

    def receive(self, who, message):
        if message is MARKER:
            self.record()
            self.awaited.discard(who)
            return
        self.balance += message
        if who in self.awaited:
            self.lists[who].append(message)
