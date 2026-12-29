"""Reference values for the page's TypeScript model, from the NumPy one.

  python3 reference.py > ../../../../src/lib/tiny-llama.reference.json
"""
import json
import numpy as np
from test_prefix_cache import Llama

m = Llama()
out = []
for text in ["Sue was scared. Mom gave her a hug. Mom saw her face. She was very", "Sue was brave. Mom gave her a hug. Mom saw her face. She was very", "Once upon a time, there was a dragon named Zed!"]:
    ids = m.encode(text)
    logits, kv = m(ids, [])
    out.append(dict(text=text, ids=ids, logits=[round(float(x), 5) for x in logits], last_k=[round(float(x), 5) for x in kv[-1, 4, 0].ravel()], first_v=[round(float(x), 5) for x in kv[0, 4, 1].ravel()]))
print(json.dumps(out, separators=(",", ":")))
