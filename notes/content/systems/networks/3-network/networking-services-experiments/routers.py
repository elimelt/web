class DatagramRouter:
    def __init__(self):
        # destination: neighbour
        self.table = {}

    def forward(self, came_from, packet):
        to = self.table[packet["to"]]
        return to, packet


class CircuitRouter:
    def __init__(self):
        # (neighbour, label): (neighbour, label)
        self.table = {}

    def forward(self, came_from, packet):
        key = came_from, packet["label"]
        to, label = self.table[key]
        return to, packet | {"label": label}
