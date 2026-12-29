from explain import Op, linearizable

run = (Op("Ana", "set", "park", 0, 47),
       Op("Ben", "saw", "café", 2, 24),
       Op("Ben", "saw", "park", 26, 48),
       Op("Cleo", "set", "pier", 0, 48))

print([f"{op.client} {op.place}" for op in linearizable(run)])
# ['Ben café', 'Ana park', 'Ben park', 'Cleo pier']
