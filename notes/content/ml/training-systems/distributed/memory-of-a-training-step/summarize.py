"""Collects the outputs of every experiment into results.json."""
import json

import worked_example


def main():
    st = json.load(open("saved-tensors.json"))
    res = {
        "environment": dict(python="3.13.18", torch="2.15.0", hardware="4-vCPU Intel Xeon VM (AMX, AVX-512 BF16), no GPU"),
        "saved_tensors": {
            "shape": st["shape"],
            "variants": {k: dict(measured=v["measured"], formula=v["formula"], measured_over_sbh=v["measured_over_sbh"],
                                 korthikanti=v["korthikanti"], weight_copies=v["weight_copies"],
                                 rows=v["rows"]) for k, v in st["variants"].items()},
        },
        "timeline": json.load(open("timeline-results.json")),
        "checkpoint_bench": json.load(open("ckpt-bench.json")),
        "checkpoint_phases": json.load(open("ckpt-phases.json")),
        "segments": json.load(open("segments.json")),
        "llama3_8b": worked_example.main(),
    }
    json.dump(res, open("results.json", "w"), indent=1)


if __name__ == "__main__":
    main()
