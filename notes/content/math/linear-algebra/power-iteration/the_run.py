"""The run that opens the note, in ordinary floating point."""

a, b = 1.0, (1 - 5**0.5) / 2
for step in range(2, 101):
    a, b = b, a + b

print(b)
