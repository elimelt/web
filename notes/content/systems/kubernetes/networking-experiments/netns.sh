#!/bin/bash
# netns.sh up|down NAME APIPORT
# A private network namespace for kube-proxy: loopback, an interface (one end of a veth pair
# whose other end also stays in the namespace; the VM kernel has no dummy driver) holding the
# "node" address 10.250.255.1 and the endpoint addresses 10.250.1.1-8 and 10.250.2.1-5,
# a route for the service CIDR, and a socat bridge so that https://127.0.0.1:APIPORT inside
# the namespace reaches the private API server on the host's 127.0.0.1:APIPORT
# through a unix socket (unix sockets are not scoped by network namespace).
set -e
cmd=$1; NS=${2:-kpbench}; AP=${3:-6448}; S=/run/$NS-api.sock
if [ "$cmd" = up ]; then
  ip netns add $NS
  ip -n $NS link set lo up
  ip -n $NS link add ep0 type veth peer name ep0p
  ip -n $NS link set ep0 up
  ip -n $NS link set ep0p up
  ip -n $NS addr add 10.250.255.1/16 dev ep0
  for i in 1 2 3 4 5 6 7 8; do ip -n $NS addr add 10.250.1.$i/16 dev ep0; done
  for i in 1 2 3 4 5; do ip -n $NS addr add 10.250.2.$i/16 dev ep0; done
  ip -n $NS route add 10.96.0.0/16 dev ep0 src 10.250.255.1
  rm -f $S
  nohup socat UNIX-LISTEN:$S,fork,mode=600 TCP:127.0.0.1:$AP >/dev/null 2>&1 & echo $! > /run/$NS-socat-host.pid
  sleep 0.2
  nohup ip netns exec $NS socat TCP-LISTEN:$AP,bind=127.0.0.1,fork,reuseaddr UNIX-CONNECT:$S >/dev/null 2>&1 & echo $! > /run/$NS-socat-ns.pid
elif [ "$cmd" = down ]; then
  for p in /run/$NS-socat-ns.pid /run/$NS-socat-host.pid; do [ -f $p ] && kill $(cat $p) 2>/dev/null; rm -f $p; done
  ip netns pids $NS 2>/dev/null | xargs -r kill 2>/dev/null || true
  sleep 0.3
  ip netns del $NS 2>/dev/null || true
  rm -f $S
fi
