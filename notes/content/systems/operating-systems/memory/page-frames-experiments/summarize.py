"""python3 summarize.py OUTPUT...: one JSON line for each run of holes.c in a guest."""
import json
import pathlib
import re
import sys

for path in sys.argv[1:]:
    text = pathlib.Path(path).read_text(errors="replace")
    find = lambda pattern: (re.search(pattern, text, re.M) or [None, None])[1]
    counters = [dict(re.findall(r"(\w+) (\d+)", line)) for line in re.findall(r"^allocstall.*$", text, re.M)]
    report = re.search(r"(?:page allocation failure: order:|invoked oom-killer:.*order=)(\d+)", text)
    after = text[report.start():] if report else ""
    zone = re.search(r"^DMA32 free:(\d+)kB boost:\d+kB min:(\d+)kB", after, re.M)
    pcp = re.search(r"free_pcp:(\d+)", after)
    print(json.dumps({
        "run": pathlib.Path(path).stem,
        "kernel": find(r"(\d+\.\d+\.\d+)$"),
        "pages_written": int(find(r"wrote (\d+)") or 0),
        "pages_kept": int(find(r"kept (\d+)") or 0),
        "large_blocks_used_up": find(r"^plugged (.*)$"),
        "order": int(report[1]) if report else None,
        "ended": "killed" if "Killed process" in text else "refused" if "REFUSED" in text else "served" if ": served" in text else "nothing asked",
        "free_kb": int(zone[1]) if zone else None,
        "min_kb": int(zone[2]) if zone else None,
        "free_pages_on_cpu_lists": int(pcp[1]) if pcp else None,
        "pages_moved": int(counters[-1]["pgmigrate_success"]) if len(counters) > 1 else None,
    }))
