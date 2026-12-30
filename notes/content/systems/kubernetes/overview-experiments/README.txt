Experiments for "Kubernetes Internals, Part 1: Architecture and the Reconciliation Model".
Python 3 standard library only; a Kubernetes v1.38.0 cluster reachable at https://127.0.0.1:6443 with a token
(defaults in kwatch.py), kubectl, and a namespace p1 that the scripts may fill and empty.

kwatch.py           watch recorder: one watch per resource type, every event with its local receipt time
run_cascade.py      records kubectl apply of a 3-replica Deployment and a rolling update (raw/cascade-N.jsonl)
attribute.py        attributes each write to its writer from managedFields and API semantics
analyze_cascade.py  raw watch stream -> ordered, attributed write sequence (cascade-N.json)
run_startup.py      creates a 30-replica Deployment and keeps the kubelet and containerd log lines of the run
analyze_startup.py  per-pod stage timeline and summary (startup.json)
fake_node.py        private control plane check: a Node with no kubelet, the kubelet's API part played by admin
audit-policy.yaml   RequestResponse audit policy used for that check
check_audit.py      joins watch events with audit records by resourceVersion (output: audit-check.txt)
trim_audit.py       one line per audited write (audit-cp9.jsonl); cascade-cp9.json is that run's write sequence
rollout_timeline.py what the rollout figure draws, from one cascade-N.json
just-patched.yaml   the Deployment as recorded right after the rollout's first write, shortened (tested against cascade-3.json)
figure_data.py      writes the data.ts of the earlier rollout-replay figure from cascade-3.json

The raw watch streams (about 0.5 MB per cascade run, 1 MB per startup run) and log excerpts are not committed;
the derived JSON files hold every number the note uses. The setup is in the note, under "How the writes were recorded, and who made them".
