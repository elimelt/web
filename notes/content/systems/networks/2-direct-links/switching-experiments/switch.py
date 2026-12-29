class Switch:
    def __init__(self, ports):
        self.ports = ports   # {1, 2, 3, 4}
        self.table = {}      # address: (port, time heard)

    def frame(self, source, to, came_in, now):
        """Returns the ports this frame leaves by."""
        self.table[source] = came_in, now

        port, heard = self.table.get(to, (None, 0))
        if port is None or now - heard > 300:
            return self.ports - {came_in}  # flood
        return {port} - {came_in}
