# run.sh <folder of build.sh> <part>: price <passes>, moves, stages <rules> or merged <rules>. Each call takes under 90 seconds and wants the machine to itself.
cd "$(dirname "$0")"; B=$1; [ "$2" = merged ] && MERGE=1
. ./setup.sh; cd $B
routed() { ip netns exec $N ./cores "$@" 2>/dev/null; }
# A firewall between the two cards, with $1 rules that a packet passes one after the other and none of which it matches.
# $2 and $3: another namespace and hook.
firewall() {
	{ echo "table ip f; delete table ip f; table ip f { chain c { type filter hook forward priority 0;"
	  for r in $(seq $1); do echo "ip saddr 192.168.$((r / 250)).$((r % 250 + 1)) drop"; done; echo "}; }"; } | sed "s/hook forward/hook ${3:-forward}/" | ip netns exec ${2:-$N} nft -f -
}
case $2 in
price)       # when is it worth handing a packet to another CPU? 64 equal flows or one, with more and more work per packet
	shift 2  # the passes to run, each about 35 seconds; results are appended
	for i in "$@"; do for rules in 0 10 20 40 80 160; do
		firewall $rules
		order="0:64 e:64 e:1"; [ $((i % 2)) = 0 ] && order="e:1 e:64 0:64"
		for c in $order; do echo "{\"pass\":$i,\"rules\":$rules,\"r\":$(routed ${c#*:} 0 0 1 ${c%:*})}"; done
	done; done >> price.jsonl ;;
moves)       # one flow, sent back and forth between CPU 1 and CPU 2 every 10 ms, at half, nine tenths and more than what one can do
	firewall 100
	most=$(routed 1 0 0 1 2 | sed 's/.*"routed":\([0-9]*\).*/\1/')
	for i in 1 2 3; do for tenths in 5 9 15; do
		echo "{\"most\":$most,\"tenths\":$tenths,\"r\":$(routed 1 0 $((most * tenths / 10)) 1 2 4 10 log-$tenths-$i.txt)}"
	done; done > moves.jsonl ;;
stages|merged)       # one TCP connection, with $3 rules in the receiver's kernel: which CPU polls the card, does the protocol work (0: the polling one) and reads
	T=$(pgrep -f 'napi/b0-' | head -1); firewall ${3:-0} $N-b input
	for i in 1 2 3 4 5 6 7; do
		order="1:0:1 1:0:2 1:4:2 1:4:3"; [ $((i % 2)) = 0 ] && order="1:4:3 1:4:2 1:0:2 1:0:1"
		for c in $order; do
			IFS=: read poll mask reader <<<"$c"
			taskset -cp $poll $T >/dev/null
			ip netns exec $N-b sh -c "echo $mask > /sys/class/net/b0/queues/rx-0/rps_cpus"
			echo "{\"rules\":${3:-0},\"poll\":$poll,\"protocol\":\"$mask\",\"reader\":$reader,\"r\":$(./stages $reader 1)}"
		done
	done >> $2.jsonl ;;
esac
ip netns del $N; ip netns del $N-b
