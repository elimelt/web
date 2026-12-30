from math import cos, log, pi, sin, sqrt
from random import random


def in_disc():
    angle = 2 * pi * random()
    radius = random()
    return radius * cos(angle), radius * sin(angle)


def evenly_in_disc():
    angle = 2 * pi * random()
    radius = sqrt(random())
    return radius * cos(angle), radius * sin(angle)


def two_normals():
    angle = 2 * pi * random()
    radius = sqrt(-2 * log(1 - random()))
    return radius * cos(angle), radius * sin(angle)
