"""The factor per step of the game's tanh network before any training.

  python3 start.py > results/start.json

The gradient of the last state's sum of squares, 50 letters before the end over
that at the end, as a fiftieth root; median of 100 sequences, five seeds. The
recurrent matrix is PyTorch's random one, then orthogonal, then the orthogonal
one times 1.5 and 2.
"""

import json

import torch

H, N = 64, 50


def factor(seed, scale):
    torch.manual_seed(seed)
    emb, rnn = torch.nn.Embedding(8, 16), torch.nn.RNN(16, H, batch_first=True)
    if scale:
        torch.nn.init.orthogonal_(rnn.weight_hh_l0, gain=scale)
    x = emb(torch.randint(0, 8, (100, N + 1))).detach().double()
    rnn.double()
    states, h = [], torch.zeros(100, H, dtype=torch.double)
    for t in range(N + 1):
        h = torch.tanh(x[:, t] @ rnn.weight_ih_l0.T + rnn.bias_ih_l0 + h @ rnn.weight_hh_l0.T + rnn.bias_hh_l0)
        h.retain_grad()
        states.append(h)
    (h**2).sum().backward()
    share = (states[0].grad.norm(dim=1) / states[-1].grad.norm(dim=1)).median().item()
    slope = torch.stack([1 - s.detach() ** 2 for s in states]).mean().item()
    return share, share ** (1 / N), slope


if __name__ == "__main__":
    torch.set_num_threads(1)
    out = {}
    for name, scale in [("pytorch", 0), ("orthogonal", 1), ("orthogonal x 1.5", 1.5), ("orthogonal x 2", 2)]:
        runs = [factor(s, scale) for s in range(5)]
        out[name] = {"left": [f"{a:.1e}" for a, _, _ in runs], "per step": [round(b, 3) for _, b, _ in runs], "mean slope": [round(c, 2) for *_, c in runs]}
    print(json.dumps(out, indent=1))
