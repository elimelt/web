Experiments for "Kubernetes Internals, Part 3: Controllers, Informers and Reconciliation".

ctlexp (Go, k8s.io/client-go v0.38.0) has one subcommand per experiment:
  main.go        client setup and dispatch
  controller.go  coalesce, latency: shared informer + rate-limited workqueue + one worker
  conflict.go    K writers incrementing one ConfigMap (naive, RetryOnConflict, informer cache)
  gc.go          ReplicaSet of N pods deleted with Background, Foreground or Orphan propagation
  lecand.go      one leader-election candidate on a Lease (15 s / 10 s / 2 s)
  wqtrace.go     replays wq-scripts.json on the real workqueue with a fake clock; its output is
                 the figure's test fixture (quartz-site/plugins/mdx/test/workqueue-stepper.fixture.json)
lead.py drives two lecand processes and measures failover. run.sh runs everything three times
against a private control plane (/opt/k8s/cluster/start-cp.sh 3 full) under /tmp/k8s-bench.lock.

Build: go build -o ctlexp .   (Go 1.27.5; modules from proxy.golang.org)

Raw results, one JSON object per line:
  coalesce.jsonl     updates, reconcile duration, events seen, reconciles, write and settle times
  latency.jsonl      quantiles (ms) of write RTT, write start -> handler, write ack -> handler, handler -> Get
  conflict.jsonl     attempts, 409 conflicts, lost increments, exhausted retries, final counter
  gc.jsonl           creation time, owner removal, pod deletion/orphaning times (ms), pod request counts
  gc-requests.jsonl  one run per policy with ReplicaSet request counts too ("rs VERB"); gc.jsonl was
                     recorded before gc.go counted ReplicaSet requests
  lead.jsonl         failover time (ms) after SIGKILL, SIGTERM, or SIGTERM with ReleaseOnCancel
  reflector-request.txt  the informer's first request (a streaming-list WATCH, no LIST)
