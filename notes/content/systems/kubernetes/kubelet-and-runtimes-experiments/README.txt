Experiments for "Kubernetes Internals, Part 5: The Kubelet, CRI and Container Runtimes".

Machine: 4-vCPU Firecracker VM, Linux 6.18.44, one-node Kubernetes v1.38.0 (cluster "cp0"),
containerd 2.4.2 (overlayfs snapshotter, CRI socket /run/containerd-k8s/containerd.sock),
runc 1.5.3, CNI plugins 1.10.0 (bridge), pause 3.10.1. cgroup v1 hybrid host, cgroupfs driver.

bench/              Go harness (p5bench): `pod` creates pods through the API server and records
                    watch events and CRI timestamps; `cri` calls the CRI directly (pod network and
                    host network); `grace` deletes running pods with and without a SIGTERM handler.
                    Build: cd bench && go build -o p5bench .   (Go 1.27, client-go v0.38.0)
runall.sh           runs all three, one exclusive flock on /tmp/k8s-bench.lock per run
extract_logs.py     copies the kubelet and containerd log lines for the benchmark pods into data/
analyze.py          joins harness output and log lines; prints the numbers quoted in the note;
                    --json writes pods.json (one row of phase timestamps per pod)
looks.py            infers when the kubelet looked from its ContainerDied lines, and prints the numbers about
                    deletes, the token volume and the 100 ms volume loops; --json writes what the kill clock
                    and the three deletions draw (their recorded.json files)
gen_figure_data.py  wrote the data of an earlier figure, no longer on the page
pid1/               pid1.sh runs any command as PID 1 and stops it as StopContainer does;
                    table.sh runs it on common entry points, results.txt is its output
pods.json           per-pod phase timestamps (ms)
data/               raw results; see data/README.txt
runc/               runc create/start/kill/delete timings taken before the cluster existed:
                    run.py (harness), pause.c (the container's program), config.json (the bundle's
                    OCI spec), runc.jsonl (3 seeds x 40 x 3 namespace sets)
