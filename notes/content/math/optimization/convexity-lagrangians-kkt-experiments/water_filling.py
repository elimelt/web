"""Divide power among noisy channels, with a proof attached."""
import numpy as np

noise = np.array([0.3, 0.6, 1.1, 2.0])

def carried(x):
    return np.log(1 + x / noise).sum()

def bought(price):
    return np.maximum(0, 1 / price - noise)

def ceiling(price, budget=1.0):
    x = bought(price)
    return carried(x) + price * (budget - x.sum())

def proved(x, price, budget, short):
    if price <= 0 or x.min() < 0:
        return False
    # Rounding may overshoot the budget by a hair.
    if x.sum() > budget * (1 + 1e-12):
        return False
    return ceiling(price, budget) - carried(x) < short

def divide(budget=1.0, short=1e-6):
    # The first price sells enough, the second sells nothing.
    low = 1 / (noise.min() + budget)
    high = 1 / noise.min()
    while True:
        price = (low + high) / 2
        x = bought(price)
        sold = x.sum()
        x = x * budget / sold
        if proved(x, price, budget, short):
            return x, price
        if sold > budget:
            low = price
        else:
            high = price

if __name__ == "__main__":
    x, price = divide()
    print(x.round(3), round(price, 3))
    print(round(carried(x), 6), round(ceiling(price), 6))
