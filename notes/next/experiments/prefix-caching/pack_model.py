"""Write stories260K.f16.bin, the model file the page's figures load.

  python3 pack_model.py stories260K.bin tok512.bin

Inputs are Karpathy's files (https://huggingface.co/karpathy/tinyllamas, MIT).
Weights are rounded to 16-bit floats and the tokenizer is embedded as JSON.
"""
import hashlib, json, os, struct, sys
import numpy as np

model, tok = (open(p, "rb").read() for p in sys.argv[1:3])
assert hashlib.sha256(model).hexdigest() == "b0a507e7ad0f626624f17112325e66691f9076d622e1d3274d103d00299f2696"
cfg = struct.unpack("7i", model[:28])
vocab, at = [], 4
while at < len(tok):
    score, n = struct.unpack("fi", tok[at:at + 8])
    vocab.append([tok[at + 8:at + 8 + n].decode("utf-8", "replace"), round(score, 4)])
    at += 8 + n
assert len(vocab) == cfg[5]
text = json.dumps(vocab, ensure_ascii=False, separators=(",", ":")).encode()
# The last maxLen * headDim values are the rotary table, which the page computes.
weights = np.frombuffer(model, np.float32, offset=28)[: -cfg[6] * (cfg[0] // cfg[3])]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../static/ml/serving-systems/prefix-caching/stories260K.f16.bin")
with open(out, "wb") as f:
    f.write(struct.pack("8I", *cfg, len(text)) + text + b" " * (len(text) % 2) + weights.astype(np.float16).tobytes())
print(os.path.getsize(out), "bytes; largest rounding error", float(np.abs(weights - weights.astype(np.float16)).max()))
