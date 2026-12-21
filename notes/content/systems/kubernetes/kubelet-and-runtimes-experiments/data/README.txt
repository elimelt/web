pod-runN.jsonl      one line per pod (run N = file name; the "run" field inside is always 1).
                    t_* and w_* are Unix ns on the node's clock: t_create_req, t_create_resp,
                    t_delete_req from the harness; w_<event> is the first watch event showing that
                    state (w_running, w_terminated, w_cond_<Condition>, w_phase_<Phase>, w_deleted).
                    cri_* come from CRI ContainerStatus / ListPodSandbox (created, started, finished).
cri-runN.jsonl      one line per sandbox, per-call latency in ms, variant podnet or hostnet. Run 1 rows
                    lack "uid"; runs 2 and 3 record it and an "error" field for interrupted trials.
grace-runN.jsonl    one line per deleted running pod, kind no-handler (/bin/tools sleep as PID 1)
                    or handler (/pause), terminationGracePeriodSeconds 3.
kubelet-p5.txt      kubelet log lines (klog, --v 2) for the benchmark pods that analyze.py reads (SyncLoop ADD,
                    PLEG events, MountVolume.SetUp succeeded, orphaned-pod cleanups), cut to 300 characters.
containerd-p5.txt   containerd log lines for the benchmark pods: start and return of RunPodSandbox,
                    CreateContainer and StartContainer.
sandbox-check.txt   one two-container pod: its shim count, network namespace mount and the
                    namespaces of the pause and application processes.
aborted-cri-run2.jsonl  the first attempt at CRI run 2, stopped when the kubelet's orphan cleanup removed a
                    sandbox mid-trial; not used (the run was repeated as cri-run2.jsonl).
analysis-output.txt the output of `python3 analyze.py data`.
