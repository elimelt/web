#!/bin/bash
# What RuntimeClass overhead changes: admission, quota, scheduling, the pod cgroup.
#   bash overhead.sh > overhead.txt
# Creates RuntimeClass p8-gvisor-overhead (handler runsc, podFixed cpu 250m,
# memory 120Mi), namespace p8q with a ResourceQuota, and a few pods; deletes them.
set -u
export PATH=/opt/k8s/bin:$PATH KUBECONFIG=${KUBECONFIG:-/opt/k8s/cluster/cp0.kubeconfig}
NS=p8q
k() { kubectl "$@"; }
pod() { # name runtimeClass cpu mem
  cat <<EOF
apiVersion: v1
kind: Pod
metadata: {name: $1, namespace: $NS}
spec:
  runtimeClassName: $2
  terminationGracePeriodSeconds: 0
  containers:
  - name: c
    image: lab.local/tools:v1
    imagePullPolicy: Never
    command: ["/bin/tools", "sleep", "3600"]
    resources:
      requests: {cpu: "$3", memory: "$4"}
      limits: {cpu: "$3", memory: "$4"}
EOF
}
k create namespace $NS >/dev/null
cat <<EOF | k apply -f - >/dev/null
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata: {name: p8-gvisor-overhead}
handler: runsc
overhead:
  podFixed: {cpu: 250m, memory: 120Mi}
---
apiVersion: v1
kind: ResourceQuota
metadata: {name: q, namespace: $NS}
spec:
  hard: {requests.cpu: "4", requests.memory: 8Gi, limits.cpu: "4", limits.memory: 8Gi}
EOF
sleep 2
echo "## 1. admission: spec.overhead copied from the RuntimeClass"
pod ov-a p8-gvisor-overhead 500m 128Mi | k apply -f - >/dev/null
k get pod -n $NS ov-a -o jsonpath='{.spec.overhead}{"\n"}'
echo "## 1b. a pod that sets a different overhead itself is rejected"
pod ov-bad p8-gvisor-overhead 500m 128Mi | sed 's/^spec:/spec:\n  overhead: {cpu: 10m, memory: 1Mi}/' | k apply -f - 2>&1 | sed 's/^/  /'
k wait -n $NS pod/ov-a --for=condition=Ready --timeout=60s >/dev/null
echo "## 2. quota usage includes the overhead (500m + 250m, 128Mi + 120Mi)"
sleep 3
k get resourcequota -n $NS q -o jsonpath='{.status.used}{"\n"}'
echo "## 3. the pod cgroup carries limits + overhead; processes inside it"
UID_A=$(k get pod -n $NS ov-a -o jsonpath='{.metadata.uid}')
for f in cpu/kubepods/pod$UID_A/cpu.cfs_quota_us cpu/kubepods/pod$UID_A/cpu.cfs_period_us cpu/kubepods/pod$UID_A/cpu.shares memory/kubepods/pod$UID_A/memory.limit_in_bytes; do
  echo "  $f = $(cat /sys/fs/cgroup/$f)"
done
echo "  processes in the pod's memory cgroup (recursive):"
find /sys/fs/cgroup/memory/kubepods/pod$UID_A -name cgroup.procs -exec cat {} + | sort -u | while read p; do
  c=$(tr '\0' ' ' </proc/$p/cmdline | cut -c1-60); echo "    ${c:-[$(cat /proc/$p/comm)] (systrap stub process)}"
done
echo "## 4. scheduling: free memory requests on the node, then a pod that fits only without overhead"
ALLOC=$(k get node vm -o jsonpath='{.status.allocatable.memory}')
USED=$(k get pods -A --field-selector spec.nodeName=vm,status.phase!=Succeeded,status.phase!=Failed -o json | python3 -c '
import json,sys
def q(s):
    u={"Ki":1<<10,"Mi":1<<20,"Gi":1<<30,"k":1000,"M":10**6,"G":10**9}
    for k,v in u.items():
        if s.endswith(k): return int(float(s[:-len(k)])*v)
    return int(s)
t=0
for p in json.load(sys.stdin)["items"]:
    r=sum(q(c.get("resources",{}).get("requests",{}).get("memory","0")) for c in p["spec"]["containers"])
    t+=r+q((p["spec"].get("overhead") or {}).get("memory","0"))
print(t)')
python3 - "$ALLOC" "$USED" <<'PY'
import sys
a=sys.argv[1]; used=int(sys.argv[2])
alloc=int(a[:-2])*1024 if a.endswith("Ki") else int(a)
print(f"  allocatable {alloc>>20} MiB, requested {used>>20} MiB, free {(alloc-used)>>20} MiB")
open("/tmp/p8-free","w").write(str((alloc-used-60*(1<<20))>>20))
PY
REQ=$(cat /tmp/p8-free)Mi
echo "  both pods below request $REQ (free minus 60 MiB) of memory"
k delete resourcequota -n $NS q >/dev/null
pod ov-fit gvisor 10m $REQ | k apply -f - >/dev/null
sleep 4
k get pod -n $NS ov-fit -o jsonpath='  gvisor (no overhead):           phase={.status.phase} node={.spec.nodeName}{"\n"}'
k delete pod -n $NS ov-fit --wait=true >/dev/null
pod ov-nofit p8-gvisor-overhead 10m $REQ | k apply -f - >/dev/null
sleep 4
k get pod -n $NS ov-nofit -o jsonpath='  p8-gvisor-overhead (+120Mi):    phase={.status.phase} node={.spec.nodeName} {.status.conditions[0].message}{"\n"}'
k delete pod -n $NS ov-a ov-nofit --wait=true >/dev/null
k delete runtimeclass p8-gvisor-overhead >/dev/null
k delete namespace $NS >/dev/null
rm -f /tmp/p8-free
