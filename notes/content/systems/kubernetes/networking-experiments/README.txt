Experiments for "Kubernetes Internals, Part 7: Networking: CNI, Services and kube-proxy".
kube-proxy v1.38.0 runs inside a private network namespace (netns.sh), so its iptables and
nftables rules never touch the host's; a private API server (start-cp.sh 5, port 6448) holds
selectorless Services with hand-written EndpointSlices whose endpoints are local addresses in
that namespace. Run as root; build the client first: gcc -O2 -o connlat connlat.c.

Scripts
  netns.sh       create or delete the namespace (veth pair, addresses, service-CIDR route, socat relay to the API)
  objects.py     create or delete Services, EndpointSlices, the Node object, the demo Services
  server.py      echo server on :8080 that writes back the address the client reached
  connlat.c      connect() latency (lat, multi), endpoint counts (dist), one long connection (hold)
  bench.py       scale runs (sync time, rule counts, latency) and the endpoint distribution (dist)
  trace.sh       kernel traces (nft monitor trace) of real connections in both modes, plus rule dumps
  held.py        one connection held while its pod leaves the Service, the Service is deleted, the pod dies
                 (needs no Kubernetes: it loads the captured rules in raw/ into namespaces of its own)
  dns.sh         query counts of getaddrinfo() under a pod's resolv.conf; dnsstub.py is the logging DNS server
  summarize.py   the tables in the note, from results.jsonl and dist.jsonl
  figure_data.py the ServiceLookup figure's data module and its test fixture (with a Python reference walk)

Data
  results.jsonl  one line per (N, run, mode): first full sync, rule counts, connect() quantiles to the
                 first and last Service in KUBE-SERVICES order and to an endpoint directly, three
                 one-Service syncs. N = 100, 1000, 2500, 5000: 3 runs each; N = 10000: 3 nftables runs
                 and 1 iptables run (its full sync took 6 min 40 s).
  dist.jsonl     endpoint counts of 20,000 connections per run and mode to a 5-endpoint Service, and the
                 rule counters and conntrack entries for one connection with 1,000 round trips
  held-*.txt     output of held.py in each mode
  dns-queries.txt every query the stub DNS server received, per name and ndots setting
  cp0-cni.txt    the lab node's CNI configuration and one pod's interface, routes, IPAM file and nat rules
  raw/kp-*.txt   the sync lines of every kube-proxy log (-v 2)
  raw/demo-*.txt the nat table (iptables-save) and kube-proxy table (nft list) for the 8 demo Services
  raw/trace-*.txt kernel traces of three connections per mode; *.endpoint.txt is the endpoint each reached
