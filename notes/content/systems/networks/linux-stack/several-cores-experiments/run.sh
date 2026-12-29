# run.sh <folder of build.sh> <part>: spread, price, moves, stages or merged. Each takes under 90 seconds and wants the machine to itself.
cd "$(dirname "$0")"; B=$1; [ "$2" = merged ] && MERGE=1
. ./setup.sh; cd $B
routed() { ip netns exec $N ./cores "$@" 2>/dev/null; }
# A firewall between the two cards, with $1 rules that a packet passes one after the other and none of which it matches.
firewall() {
	{ echo "table ip f; delete table ip f; table ip f { chain c { type filter hook forward priority 0;"
	  for r in $(seq $1); do echo "ip saddr 192.168.$((r / 250)).$((r % 250 + 1)) drop"; done; echo "}; }"; } | ip netns exec $N nft -f -
}
case $2 in
spread)      # 100 rules: one CPU for everything; many flows on three CPUs; one flow; one big flow among small ones
	firewall 100
	for i in 1 2 3 4 5 6 7; do
		order="0:64:0 e:64:0 e:1:0 e:64:900"; [ $((i % 2)) = 0 ] && order="e:64:900 e:1:0 e:64:0 0:64:0"
		for c in $order; do IFS=: read mask flows big <<<"$c"; routed $flows $big 0 1 $mask; done
	done > spread.jsonl ;;
price)       # when is it worth handing a packet to another CPU? 64 equal flows, with more and more work per packet
	for i in 1 2 3; do for rules in 0 10 20 40 80 160; do
		firewall $rules
		for mask in $([ $((i % 2)) = 0 ] && echo e 0 || echo 0 e); do echo "{\"rules\":$rules,\"r\":$(routed 64 0 0 1 $mask)}"; done
	done; done > price.jsonl ;;
moves)       # one flow, sent back and forth between CPU 1 and CPU 2 every 10 ms, at half, nine tenths and more than what one can do
	firewall 100
	most=$(routed 1 0 0 1 2 | sed 's/.*"routed":\([0-9]*\).*/\1/')
	for i in 1 2 3; do for tenths in 5 9 15; do
		echo "{\"most\":$most,\"tenths\":$tenths,\"r\":$(routed 1 0 $((most * tenths / 10)) 1 2 4 10 log-$tenths-$i.txt)}"
	done; done > moves.jsonl ;;
stages|merged)       # one TCP connection: which CPU polls the card, does the protocol work (0: the polling one) and reads
	T=$(pgrep -f 'napi/b0-' | head -1)
	for i in 1 2 3 4 5 6 7; do
		order="1:0:1 1:0:2 1:4:2 1:4:3"; [ $((i % 2)) = 0 ] && order="1:4:3 1:4:2 1:0:2 1:0:1"
		for c in $order; do
			IFS=: read poll mask reader <<<"$c"
			taskset -cp $poll $T >/dev/null
			ip netns exec $N-b sh -c "echo $mask > /sys/class/net/b0/queues/rx-0/rps_cpus"
			echo "{\"poll\":$poll,\"protocol\":\"$mask\",\"reader\":$reader,\"r\":$(./stages $reader 1)}"
		done
	done > $2.jsonl ;;
esac
ip netns del $N; ip netns del $N-b
