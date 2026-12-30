"""The arithmetic behind the note on power provisioning.

Inputs are the numbers printed in Fan, Weber and Barroso (ISCA 2007);
everything else is computed here. Run: python3 provisioning.py
"""

import json
import math

LABEL, MEASURED = 251, 145  # watts, Table 1 and section 3.1
IDLE = 0.5                  # "never below 50% of peak", section 5.2

# Table 3: average and highest draw, % of the sum of measured peaks
TABLE3 = {
    "Websearch": (68.0, 93.5),
    "Webmail": (77.8, 86.5),
    "Mapreduce": (69.6, 90.1),
    "All three": (72.1, 85.4),
    "Real datacenter": (59.5, 71.9),
}
# Table 2: more machines (%) with a limit acting 0% and 1% of the time
TABLE2 = {
    "Websearch": (7.0, None),
    "Webmail": (15.6, None),
    "Mapreduce": (11.0, 21.5),
    "All three": (17.1, 21.7),
    "Real datacenter": (39.1, 44.7),
}


def room(peak):
    """How many more machines fit, in %, if the group peaks at peak %."""
    return 100 * (100 / peak - 1)


def chance_reach(servers, windows, risk):
    """Points above its average that a group of independent servers passes
    in any of `windows` readings with probability at most `risk`
    (Hoeffding's inequality and a union bound; each server draws
    between IDLE and all of its own maximum)."""
    spread = 100 * (1 - IDLE)
    return spread * math.sqrt(math.log(windows / risk) / (2 * servers))


def new_idle(draw, idle):
    """The same load on servers with the same maximum and another idle."""
    return 100 - (100 - draw) * (1 - idle) / (1 - IDLE)


def main():
    windows = 183 * 24 * 6
    cap = {k: 100 / (1 + v[1] / 100) for k, v in TABLE2.items() if v[1]}
    out = {
        "servers_on_1MW": {
            "label": 1e6 / LABEL,
            "measured": 1e6 / MEASURED,
            "group": 1e6 / MEASURED * (1 + room(71.9) / 100),
            "limit": 1e6 / MEASURED * 1.447,
        },
        "never_used_by_label": 100 * (1 - MEASURED / LABEL),
        "years_of_electricity_at_11_dollars": 11 / (0.80 * 0.85 * 1.5),
        "room": {k: room(v[1]) for k, v in TABLE3.items()},
        "swing": {k: v[1] - v[0] for k, v in TABLE3.items()},
        "chance_reach_5000": chance_reach(5000, windows, 0.003),
        "datacenter_as_busy_as_the_mix": room(72.1 + 71.9 - 59.5),
        "limit_level": cap,
        "points_shaved_by_the_limit": {
            k: TABLE3[k][1] - v for k, v in cap.items()
        },
        "hours_a_month_limited": 9.0 * 47.9 / 60,
        "idle_at_a_tenth": {
            k: [new_idle(d, 0.1) for d in v] for k, v in TABLE3.items()
        },
        "half_busy": 2 * 0.5 - 0.5**1.4,
    }
    rounded = json.loads(json.dumps(out), parse_float=lambda s: round(float(s), 2))
    print(json.dumps(rounded, indent=2))


if __name__ == "__main__":
    main()
