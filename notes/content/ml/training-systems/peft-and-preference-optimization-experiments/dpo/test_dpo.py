"""  python3 test_dpo.py     Checks the model, the switch and the loss before any training run is believed."""
import json, os
import torch
from adapter import Adapted, dpo_loss
from story_model import Stories

HERE = os.path.dirname(os.path.abspath(__file__))
torch.set_num_threads(1)
torch.manual_seed(0)
m = Stories()

# 1. The same logits as the NumPy model that checks the site's other figures.
for ref in json.load(open(os.path.join(HERE, "../../../../../src/lib/tiny-llama.reference.json"))):
    assert m.encode(ref["text"]) == ref["ids"]
    worst = (m(torch.tensor([ref["ids"]]))[0, -1] - torch.tensor(ref["logits"])).abs().max().item()
    assert worst < 1e-3, worst

# 2. Sampling with stored K,V sees the same logits as a whole run.
ids = torch.tensor([m.encode("One day, Tom found a ball.")])
past = []
m(ids[:, :5], past)
steps = [m(ids[:, i:i + 1], past)[0, -1] for i in range(5, ids.shape[1])]
assert (torch.stack(steps) - m(ids)[0, 5:]).abs().max() < 1e-3


def rows(texts, at):
    t = [m.encode(x) for x in texts]
    n = max(map(len, t))
    return torch.tensor([x + [0] * (n - len(x)) for x in t]), torch.tensor([at] * len(t)), torch.tensor([len(x) for x in t])


good, bad = rows(["Tom was very happy.", "Tom was happy and he ran"], 4), rows(["Tom was very sad and cold.", "Tom fell."], 4)
start = m.log_prob(good).detach()

# 3. A new adapter changes nothing: loss is log 2. Its gradient reaches B only, since B is zero, and no frozen weight.
loss = dpo_loss(m.log_prob, good, bad, 0.1)
assert abs(loss.item() - 0.6931472) < 1e-6
loss.backward()
assert all(p.grad.abs().max() > 0 for k, p in m.named_parameters() if k.endswith("B"))
assert all(p.grad.abs().max() == 0 for k, p in m.named_parameters() if k.endswith("A"))
assert sorted({k[-1] for k, p in m.named_parameters() if p.requires_grad}) == ["A", "B"]
print("trained", sum(p.numel() for p in m.parameters() if p.requires_grad), "frozen", m.frozen)

# 4. After steps that change the model, the switch gives back the old one, to the bit.
opt = torch.optim.Adam((p for p in m.parameters() if p.requires_grad), 3e-3)
for _ in range(20):
    opt.zero_grad()
    dpo_loss(m.log_prob, good, bad, 0.1).backward()
    opt.step()
assert (m.log_prob(good) - start).abs().min() > 0.1
Adapted.on = False
assert torch.equal(m.log_prob(good), start)
Adapted.on = True

# 5. The printed loss is the paper's equation 7, written out with a second model as the reference.
old = Stories()
lr = lambda y: m.log_prob(y) - old.log_prob(y)
long = -torch.log(torch.sigmoid(0.1 * lr(good) - 0.1 * lr(bad))).mean()
assert abs(long.item() - dpo_loss(m.log_prob, good, bad, 0.1).item()) < 1e-5
print("ok")
