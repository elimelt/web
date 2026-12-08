"""Run workload.py under an in-process profiler and print the workload's own timing line.

    python inproc.py MODE CORPUS REPEATS

MODE is one of
  cprofile   deterministic instrumentation (cProfile: a C hook on every call and return)
  pyhook     sys.setprofile with a Python callback that counts call events per function
  itimer     statistical sampler: SIGPROF every 1 ms of CPU time (setitimer ITIMER_PROF),
             the handler walks the Python stack and counts the folded stack
The profile data are discarded; only the slowdown is of interest. A summary of what each
profiler collected goes to stderr.
"""
import collections
import signal
import sys

import workload


def main():
    mode, corpus, repeats = sys.argv[1], sys.argv[2], sys.argv[3]
    sys.argv = ["workload.py", corpus, repeats]
    if mode == "cprofile":
        import cProfile
        import pstats
        prof = cProfile.Profile()
        prof.enable()
        workload.main()
        prof.disable()
        st = pstats.Stats(prof)
        print(f"cprofile calls={st.total_calls} primitive={st.prim_calls}", file=sys.stderr)
    elif mode == "pyhook":
        counts = collections.Counter()

        def hook(frame, event, arg):
            if event == "call" or event == "c_call":
                counts[frame.f_code] += 1

        sys.setprofile(hook)
        workload.main()
        sys.setprofile(None)
        print(f"pyhook events={sum(counts.values())}", file=sys.stderr)
    elif mode == "itimer":
        stacks = collections.Counter()

        def on_prof(signum, frame):
            names = []
            while frame is not None:
                names.append(frame.f_code.co_qualname)
                frame = frame.f_back
            stacks[";".join(reversed(names))] += 1

        signal.signal(signal.SIGPROF, on_prof)
        signal.setitimer(signal.ITIMER_PROF, 0.001, 0.001)
        workload.main()
        signal.setitimer(signal.ITIMER_PROF, 0, 0)
        print(f"itimer samples={sum(stacks.values())} stacks={len(stacks)}", file=sys.stderr)
    else:
        raise SystemExit(f"unknown mode {mode}")


if __name__ == "__main__":
    main()
