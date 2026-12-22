Scheduler experiments for "Kubernetes Internals, Part 4: The Scheduler".

All runs use the Kubernetes v1.38.0 release binaries on a private control plane
(/opt/k8s/cluster/start-cp.sh 4: etcd and kube-apiserver on 127.0.0.1:6447, no
controller-manager, no kubelet). Nodes are Node objects created through the API.

kapi.py               stdlib-only API client (bearer token, one HTTPS connection per thread)
throughput.py         throughput and per-pod latency vs node count, percentageOfNodesToScore,
                      opportunistic batching and client QPS; writes throughput.jsonl
placement.py          records where kube-scheduler places a 14-pod sequence on an 8-node
                      heterogeneous cluster under LeastAllocated and MostAllocated, with every
                      plugin score parsed from its -v=10 log; writes placements.json
make_figure_data.py   writes the SchedulePod figure's data.ts from placements.json
throughput.jsonl      one JSON line per run (3 repetitions per configuration)
placements.json       recorded placements and per-plugin, per-node scores

Run:
  /opt/k8s/cluster/start-cp.sh 4
  python3 throughput.py throughput.jsonl --pods 1000
  python3 placement.py placements.json
  python3 make_figure_data.py placements.json \
      ../../../../quartz-site/plugins/mdx/src/components/schedule-pod/data.ts
  /opt/k8s/cluster/stop-cp.sh 4 wipe

The figure's test (notes/quartz-site/plugins/mdx/test/schedule-pod.test.mjs) reads
placements.json and checks every plugin score the figure computes against the log.
