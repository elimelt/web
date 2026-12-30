Experiments for "Kubernetes Internals, Part 2: The API Server and etcd".

Machine: 4-vCPU Firecracker VM, Linux 6.18.44, root ext4 on virtio (mounted nobarrier),
etcd 3.7.3 and kube-apiserver v1.38.0 (official binaries), Go 1.27.5. Shared with other
work; every timed run held an exclusive flock on /tmp/k8s-bench.lock.

Build (needs go.etcd.io/etcd/client/v3 v3.7.3 from the Go module proxy):
  GOFLAGS=-mod=mod go build -o etcdbench ./cmd/etcdbench && GOFLAGS=-mod=mod go build -o k8sbench ./cmd/k8sbench

Files
  cmd/etcdbench/main.go   etcd put latency/throughput (sequential, C concurrent clients), fdatasync timing
  cmd/k8sbench/main.go    create ConfigMaps, LIST cost (rv=0, consistent, paged, streaming list), watch latency
  cmd/k8sbench/trace.go   the recorded session that the consoles are tested against
  run_etcd.sh             etcd runs: fresh single-member etcd on :2399, with fsync and --unsafe-no-fsync
  run_list.sh             one round of LIST runs; cp1 API server :6444 (watch cache on) and a second
                          API server :16444 on the same etcd with --watch-cache-sizes=configmaps#0
  run_watch.sh            write-to-event latency, 1/100/500 watchers (cache) and 1/100 (no cache)
  summ_list.py            summary table of list.jsonl
  etcd.jsonl              etcd results (one JSON line per run)
  create.jsonl            creation of 1k/10k/50k ConfigMaps (1000-byte payload) with 32 concurrent clients
  list.jsonl              LIST results; "client_decoded": true marks rows whose time includes the
                          client's JSON decoding (rounds 1-2 of paged and watchlist; excluded from the note)
  watch.jsonl             watch delivery latency
  trace1.jsonl, trace2.jsonl  two runs of `k8sbench trace` on a control plane with
                          --etcd-compaction-interval=20s (cache :6445, no ConfigMap cache :16445)
  follow.py               a client's list-and-watch loop, as printed in the note
  follow_test.py          runs it against a small fake server that cuts its log and drops connections
  demo-configmap.json     the traced ConfigMap as JSON, for the managedFields size

Commands
  ./run_etcd.sh etcd.jsonl
  /opt/k8s/cluster/start-cp.sh 1   # plus the second API server, flags in run_list.sh header
  ./k8sbench create -ns bench-50k -n 50000 -c 32      # likewise bench-1k, bench-10k
  for r in 1 2 3 4; do ./run_list.sh list.jsonl $r; done; python3 summ_list.py list.jsonl
  ./run_watch.sh watch.jsonl
  ./k8sbench trace -server https://127.0.0.1:6445 -nocache https://127.0.0.1:16445 -etcd 127.0.0.1:2399 -ns trace
