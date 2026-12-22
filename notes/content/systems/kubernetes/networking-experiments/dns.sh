#!/bin/bash
# dns.sh OUTDIR: count the DNS queries glibc's getaddrinfo() sends for names with 1 to 4 dots
# under the resolv.conf the kubelet writes for a ClusterFirst pod (ndots:5, three cluster
# search domains plus one inherited from the node), and under ndots:1 and a trailing dot.
# Runs in a private network namespace and mount namespace; the host's resolv.conf is untouched.
set -e; OUT=$1; HERE=$(cd $(dirname $0); pwd); mkdir -p $OUT
ip netns add kpdns; ip -n kpdns link set lo up; ip -n kpdns addr add 127.0.0.53/8 dev lo 2>/dev/null || true
ip netns exec kpdns python3 -I $HERE/dnsstub.py $OUT/dns-queries.txt & SP=$!; sleep 0.5
for nd in 5 1; do
  printf 'nameserver 127.0.0.53\nsearch default.svc.cluster.local svc.cluster.local cluster.local corp.example\noptions ndots:%s\n' $nd > $OUT/resolv-ndots$nd.conf
  for name in web web.default api.example.org api.example.org. www.api.example.org; do
    echo "== ndots:$nd $name" >> $OUT/dns-queries.txt
    ip netns exec kpdns unshare -m sh -c "mount --bind $OUT/resolv-ndots$nd.conf /etc/resolv.conf && python3 -I -c \"
import socket,sys
try: print(sorted({a[4][0] for a in socket.getaddrinfo(sys.argv[1], 80, proto=socket.IPPROTO_TCP)}))
except socket.gaierror as e: print('error', e)\" $name" >> $OUT/dns-queries.txt 2>&1
  done
done
kill $SP; ip netns del kpdns
