#!/bin/bash
# Starts one two-container pod and records how its sandbox is built: the network namespace's
# bind mount, the shim process(es), and the namespaces and parent of the pause and app processes.
export PATH=/opt/k8s/bin:$PATH KUBECONFIG=/opt/k8s/cluster/cp0.kubeconfig
C="crictl --runtime-endpoint unix:///run/containerd-k8s/containerd.sock"
kubectl apply -f "$1" >/dev/null
kubectl -n p5 wait --for=condition=Ready pod/p5-two --timeout=60s >/dev/null
SB=$($C pods --name p5-two --state ready -q 2>/dev/null | head -1)
echo "sandbox $SB (pod p5/p5-two, two containers running /bin/tools sleep)"
NSP=$($C inspectp $SB 2>/dev/null | grep -o "/var/run/netns/cni-[0-9a-f-]*" | head -1)
echo "network namespace path in the sandbox: $NSP"
echo "mountinfo: $(grep "$(basename $NSP)" /proc/self/mountinfo | awk '{print $5, $9}')"
echo "inode of the mounted namespace: $(stat -L -c %i $NSP)"
echo "containerd-shim-runc-v2 processes with -id $SB: $(ps -eo args | grep containerd-shim-runc-v2 | grep -c -- "-id $SB")"
show() { local pid=$1; local pp=$(ps -o ppid= -p $pid | tr -d ' '); echo "pid $pid $(readlink /proc/$pid/ns/net) $(readlink /proc/$pid/ns/ipc) $(readlink /proc/$pid/ns/uts) $(readlink /proc/$pid/ns/pid) cmd [$(tr '\0' ' ' < /proc/$pid/cmdline)] parent $pp [$(ps -o args= -p $pp | cut -c1-48)...]"; }
spid=$($C inspectp -o json $SB 2>/dev/null | jq '.info.pid')
echo "pause:     $(show $spid)"
for c in $($C ps --pod $SB -q 2>/dev/null); do
  pid=$($C inspect -o json $c 2>/dev/null | jq '.info.pid')
  echo "container: $(show $pid)"
done
kubectl -n p5 delete pod p5-two --wait=true >/dev/null
