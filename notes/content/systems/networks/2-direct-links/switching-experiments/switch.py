class Switch:
    def __init__(self, ports):
        self.ports = ports  # {1, 2, 3, 4}
        # address: (port, time heard)
        self.table = {}

    def frame(self, source, to,
              came_in, now):
        """Ports this frame leaves by."""
        self.table[source] = came_in, now

        port, heard = self.table.get(
            to, (None, 0))
        if (port is None
                or now - heard > 300):
            # flood
            return self.ports - {came_in}
        return {port} - {came_in}
