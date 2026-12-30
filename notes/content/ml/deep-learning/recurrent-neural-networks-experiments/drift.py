"""Does the factor stay where a tanh network of the recall game was started?

  python3 drift.py > results/drift.json

An orthogonal recurrent matrix times 1.5, trained to recall 100 letters back as
in recall.py. The factor per letter is start.py's, over the last 50 letters,
after 0 to 200 updates.
"""

import json

import torch


def factor(emb, rnn, n=50):
    x = emb(torch.randint(0, 8, (100, n + 1), generator=torch.Generator().manual_seed(7))).detach().double()
    Wx, U, bx, bh = (p.detach().double() for p in rnn.parameters())
    states, h = [], torch.zeros(100, rnn.hidden_size, dtype=torch.double)
    for t in range(n + 1):
        h = torch.tanh(x[:, t] @ Wx.T + bx + h @ U.T + bh)
        if t == 0:
            h.requires_grad_()
        h.retain_grad()
        states.append(h)
    (h**2).sum().backward()
    return (states[0].grad.norm(dim=1) / states[-1].grad.norm(dim=1)).median().item() ** (1 / n)


def run(seed, n=100, at=(0, 20, 50, 100, 200)):
    torch.manual_seed(seed)
    draw = torch.Generator().manual_seed(1000 + seed)
    emb, rnn, out = torch.nn.Embedding(8, 16), torch.nn.RNN(16, 64, batch_first=True), torch.nn.Linear(64, 8)
    torch.nn.init.orthogonal_(rnn.weight_hh_l0, gain=1.5)
    params = [*emb.parameters(), *rnn.parameters(), *out.parameters()]
    adam, seen = torch.optim.Adam(params, 3e-3), {}
    for step in range(max(at) + 1):
        if step in at:
            seen[step] = round(factor(emb, rnn), 3)
        x = torch.randint(0, 8, (64, n + 1), generator=draw)
        loss = torch.nn.functional.cross_entropy(out(rnn(emb(x))[0][:, -1]), x[:, 0])
        adam.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        adam.step()
    return seen


if __name__ == "__main__":
    torch.set_num_threads(1)
    print(json.dumps([run(seed) for seed in range(5)], indent=1))
