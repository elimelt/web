"""Every number in the note. python3 sums.py > sums.json

Cell figures: Panasonic NCR18650B datasheet (243 Wh/kg, 676 Wh/L, 3.6 V,
3350 mAh typical, 18.5 x 65.3 mm). Everything else is arithmetic.
"""
import json
from math import pi

YEAR, MONTH = 365.25 * 24, 365.25 * 2       # hours
WH_PER_G, WH_PER_CM3 = 0.243, 0.676
CELL_WH = 3.6 * 3.350


def battery(watts, hours):
    wh = watts * hours
    return {"Wh": wh, "g": wh / WH_PER_G, "cm3": wh / WH_PER_CM3,
            "cells": wh / CELL_WH}


def rise(watts, side_cm, h=10):
    """Degrees above still air for a cube with all six faces free."""
    return watts / (h * 6 * (side_cm / 100) ** 2)


SENSOR, RADIO, DUTY = 0.5e-3, 15e-3, 0.01
sums = {
    "10 mW, a year": battery(10e-3, YEAR),
    "1 mW, a year": battery(1e-3, YEAR),
    "days at 1 mW from 1 g": WH_PER_G / 1e-3 / 24,
    "mW for a month from 8 g": 8 * WH_PER_G / MONTH * 1e3,
    "sensor and radio, a year": battery(SENSOR + RADIO * DUTY, YEAR),
    "sensor halved": battery(SENSOR / 2 + RADIO * DUTY, YEAR),
    "radio halved": battery(SENSOR + RADIO * DUTY / 2, YEAR),
    "mJ in 100 s": [SENSOR * 100e3, RADIO * 1e3],
    "duty cycle where they are equal": SENSOR / RADIO,
    "rise of a 1 cm cube at 10 mW": rise(10e-3, 1),
    "rise of a 10 cm cube at 10 W": rise(10, 10),
    # 4 e s T^3, painted or plastic surface at 300 K
    "radiation, W/(m2 K)": 4 * 0.9 * 5.670374e-8 * 300**3,
    # A solid or watery cm3 holds 2 to 4 J per degree
    "minutes to warm a 1 cm cube": [c / (10 * 6e-4) / 60 for c in (2, 4)],
    # Against an AA (LR6) at its largest, 14.5 x 50.5 mm
    "cell volume over an AA's": 18.5**2 * 65.3 / (14.5**2 * 50.5),
    "seconds in 100 where radio and sensor are equal": 100 * SENSOR / RADIO,
    # A cell by its outside, to compare with the datasheet's 676 Wh/L
    "Wh per L by size": CELL_WH / (pi * 0.925**2 * 6.53) * 1e3,
}
if __name__ == "__main__":
    print(json.dumps(sums, indent=1))
