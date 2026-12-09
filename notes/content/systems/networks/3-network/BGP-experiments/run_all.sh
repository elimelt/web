#!/bin/bash
# Runs every GoBGP configuration in three chunks; each chunk holds the bench lock once (~5 min).
set -u
S=/home/claude/scratch/r10-bgp
E=/home/claude/wt/r10-bgp/notes/content/systems/networks/3-network/BGP-experiments
R=$S/res
V4=$S/go/bin
V3=$S/gobgp-v3
mkdir -p $R
chunk() { # chunk-id then name:bindir:topo:policy ...
  local script=$R/chunk-$1.sh; shift
  echo "#!/bin/bash" > $script
  for spec in "$@"; do
    IFS=: read name bin topo pol <<< "$spec"
    echo "[ -s $R/$name.json ] || { python3 -I $E/run_gobgp.py --gobgpd $bin/gobgpd --gobgp $bin/gobgp --topo $topo --policy $pol --runs 10 --out $R/$name.json --scratch $S > $R/$name.log 2>&1; echo \"$name exit \$?\" >> $R/done.txt; }" >> $script
  done
  chmod +x $script
  flock /tmp/locks/bench.lock taskset -c 2,3 $script
}
chunk a v4-clique3:$V4:clique3:plain v4-clique4:$V4:clique4:plain v4-clique5:$V4:clique5:plain v4-clique6:$V4:clique6:plain
chunk b v4-clique7:$V4:clique7:plain v4-clique8:$V4:clique8:plain v4-gao-gr:$V4:gao:gr
chunk c v4-gao-plain:$V4:gao:plain v3-gao-gr:$V3:gao:gr
echo ALLDONE >> $R/done.txt
