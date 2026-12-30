"""Check llama.py, the listing on the page.

  python3 test_llama.py

1. Greedy text of stories260K against what llama2.c wrote (llama2c_output.json).
2. Tokens fed one at a time through the cache against the whole text at once.
3. Random weights in six shapes, against LlamaForCausalLM of Hugging Face
   transformers. Skipped when torch or transformers is missing.
"""
import json
import os

import numpy as np

import stories
from llama import forward

HERE = os.path.dirname(os.path.abspath(__file__))


def against_llama2c():
    cfg, w, pieces = stories.load()
    for run in json.load(open(os.path.join(HERE, "llama2c_output.json")))["runs"]:
        ids, cache = stories.encode(pieces, run["prompt"]), []
        text, scores = run["prompt"], forward(cfg, w, ids, cache)
        # llama2.c runs positions 0 to 255 and stops early only at a new start token.
        for _ in range(256 - len(ids) + 1):
            new = int(scores.argmax())
            if new == 1:
                break
            text += pieces[new][0].replace("<0x0A>", "\n")
            scores = forward(cfg, w, [new], cache)
        assert text == run["text"], (text, run["text"])
        print(f"llama2.c: {len(cache[0][0])} tokens after {run['prompt']!r}, same text")


def with_and_without_cache():
    cfg, w, pieces = stories.load()
    ids = stories.encode(pieces, "Sue was scared. Mom gave her a hug. Mom saw her face.")
    cache, worst = [], 0.0
    for i, t in enumerate(ids):
        one = forward(cfg, w, [t], cache)
        worst = max(worst, float(np.abs(one - forward(cfg, w, ids[:i + 1], [])).max()))
    print(f"cache: {len(ids)} tokens one at a time or all at once, largest difference {worst:.1e}")
    assert worst < 1e-4


SHAPES = [  # layers, width, heads, key-value heads, feed-forward, vocabulary, base, tied
    (2, 64, 8, 8, 172, 100, 1e4, False), (2, 64, 8, 2, 224, 100, 5e5, False), (3, 64, 8, 1, 96, 100, 5e5, True),
    (1, 48, 2, 2, 100, 50, 1e4, True), (4, 128, 16, 4, 448, 300, 5e5, False), (2, 32, 1, 1, 64, 50, 1e4, False)]


def against_transformers():
    try:
        import torch
        from transformers import LlamaConfig, LlamaForCausalLM, __version__
    except ImportError as e:
        print("transformers: skipped,", e)
        return
    torch.manual_seed(0)
    for L, d, H, KV, ff, V, base, tied in SHAPES:
        c = LlamaConfig(num_hidden_layers=L, hidden_size=d, num_attention_heads=H, num_key_value_heads=KV, intermediate_size=ff, vocab_size=V, rope_theta=base,
                        tie_word_embeddings=tied, rms_norm_eps=1e-5, max_position_embeddings=8192, attn_implementation="eager")
        model = LlamaForCausalLM(c).double().eval()
        with torch.no_grad():
            for p in model.parameters():  # the default start is so small that every score is nearly equal
                p.copy_(torch.randn_like(p) * (d ** -0.5 if p.dim() == 2 else 1))
        w = {k: v.numpy() for k, v in model.state_dict().items()}
        ids = np.random.default_rng(L).integers(0, V, 40)
        with torch.no_grad():
            want = model(torch.tensor(ids)[None]).logits[0].numpy()
        cache = []
        got = [forward(c.to_dict(), w, ids[:25], cache)] + [forward(c.to_dict(), w, ids[i:i + 1], cache) for i in range(25, 40)]
        worst = np.abs(np.array(got) - want[24:]).max()
        print(f"transformers {__version__}: {L} layers, width {d}, {H} heads, {KV} key-value, largest difference {worst:.1e} of scores up to {np.abs(want).max():.1f}")
        assert worst < 1e-3


if __name__ == "__main__":
    against_llama2c()
    with_and_without_cache()
    against_transformers()
