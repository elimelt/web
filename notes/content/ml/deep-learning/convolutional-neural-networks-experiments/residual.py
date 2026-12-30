import torch.nn as nn


class Block(nn.Module):
    def __init__(self, maps):
        super().__init__()
        self.F = nn.Sequential(
            nn.Conv2d(maps, maps, 3, padding=1, bias=False),
            nn.BatchNorm2d(maps),
            nn.ReLU(),
            nn.Conv2d(maps, maps, 3, padding=1, bias=False),
            nn.BatchNorm2d(maps),
        )

    def forward(self, x):
        return (x + self.F(x)).relu()
