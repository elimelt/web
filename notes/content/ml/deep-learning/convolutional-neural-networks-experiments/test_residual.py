"""python test_residual.py: what the note says of the block."""

import torch
from residual import Block

torch.manual_seed(0)
x = torch.randn(4, 16, 14, 14).relu()  # what the block before hands over
block = Block(16)
assert block(x).shape == x.shape
assert not torch.allclose(block(x), x)

# With its last layer at zero, F is zero and the block passes x on unchanged.
last = block.F[-1]
torch.nn.init.zeros_(last.weight)
assert torch.equal(block(x), x)

# A bias before batch normalization would be subtracted again with the mean.
norm = torch.nn.BatchNorm2d(16)
assert torch.allclose(norm(x + 3), norm(x), atol=1e-5)
print("ok, torch", torch.__version__)
