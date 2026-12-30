"""Does it matter when a program sets SO_RCVBUF? 200 Mbit/s, 100 ms round trip.

The receiver reads at once and asks for its buffer before listen(), after its
first recv(), both, or not at all. Needs root, iproute2 and linkem:

    cc -O2 -Wall -o linkem linkem.c
    sudo python3 rcvbuf_order.py         # writes results_order.json
"""

import json
import os
import statistics

import run_experiments as lab

lab.SND, lab.RCV = "fo_snd", "fo_rcv"
SMALL, BIG = 65536, 4 << 20
CASES = {
    "never": (0, 0),
    "4 MiB before listen": (BIG, 0),
    "4 MiB after the first recv": (0, BIG),
    "64 KiB before listen, 4 MiB after the first recv": (SMALL, BIG),
}


def main():
    lab.setup()
    rows = []
    for name, (early, late) in CASES.items():
        for rep in range(3):
            with lab.Link(50) as link:
                snd, rcv = lab.transfer(["--rcvbuf", str(early), "--rcvbuf-late", str(late)], 6.0)
            s = [x for x in snd["samples"] if x["t"] >= 3]
            span = s[-1]["t"] - s[0]["t"]
            rows.append({
                "case": name, "rep": rep, "shift": rcv["rcv_wscale"],
                "so_rcvbuf_effective": rcv["so_rcvbuf_effective"],
                "window": statistics.median(x["snd_wnd"] for x in s),
                "window_max": max(x["snd_wnd"] for x in s),
                "goodput_mbit": (s[-1]["bytes_acked"] - s[0]["bytes_acked"]) * 8 / span / 1e6,
                "srtt_ms": statistics.median(x["rtt_us"] for x in s) / 1e3, "linkem": link.log})
            print({k: v for k, v in rows[-1].items() if k != "linkem"}, flush=True)
    for ns in (lab.SND, lab.RCV):
        lab.sh(f"ip netns del {ns}")
    with open(os.path.join(lab.HERE, "results_order.json"), "w") as f:
        json.dump({"environment": lab.environment(), "rtt_ms": 100, "runs": rows}, f, indent=1)


if __name__ == "__main__":
    main()
