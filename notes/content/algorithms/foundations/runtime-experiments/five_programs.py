"""The five programs of the note. step() stands for the work being counted."""

steps = 0


def step():
    global steps
    steps += 1


def halve(n):
    while n > 1:
        n = n // 2
        step()


def pairs(n):
    for i in range(n):
        for j in range(i):
            step()


def grow(n):
    size = 1
    while size <= n:
        for j in range(size):
            step()
        size = size * 2


def strides(n):
    for i in range(1, n + 1):
        for j in range(0, n, i):
            step()


def calls(n):
    step()
    if n > 0:
        calls(n - 1)
        calls(n - 1)


def count(program, n):
    global steps
    steps = 0
    program(n)
    return steps
