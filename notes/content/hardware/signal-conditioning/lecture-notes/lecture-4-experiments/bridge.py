from nodes import node_voltages

bridge = [
    ("in", "p", 100), ("p", "gnd", 300),
    ("in", "q", 300), ("q", "gnd", 100),
    ("p", "q", 150),
]
volts = node_voltages(bridge, {"in": 12, "gnd": 0})
# p is at 7.5 V and q at 4.5 V
assert abs(volts["p"] - 7.5) < 1e-9
assert abs(volts["q"] - 4.5) < 1e-9
