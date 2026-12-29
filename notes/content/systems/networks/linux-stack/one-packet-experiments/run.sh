#!/bin/bash
# Records every way of reading, in turn, ROUNDS times. Run it as root from the
# build directory, on a machine that does nothing else:
#   run.sh <receive interrupt> <first round> > raw.jsonl
# Even rounds go through the list backwards.
set -e
irq=$1 first=${2:-1} rounds=${ROUNDS:-4} n=${ANSWERS:-50}
other=1 same=2                      # the reader's CPU; the interrupt goes to CPU 2
old=$(cat /proc/irq/$irq/smp_affinity)
trap 'echo $old > /proc/irq/$irq/smp_affinity' EXIT
echo 4 > /proc/irq/$irq/smp_affinity

runs=("sleep other all" "sleep same all" "awake other all" "awake same all"
      "busy other all" "spin other all" "spin same all"
      "sleep other irq" "sleep same irq" "spin other irq")
for ((r = first; r < first + rounds; r++)); do
  for ((k = 0; k < ${#runs[@]}; k++)); do
    j=$k; ((r % 2)) || j=$((${#runs[@]} - 1 - k))
    set -- ${runs[$j]}
    ./path $1 $n ${!2} $irq $3 | sed "s/^{/{\"way\":\"$1-$2\",\"stamped\":\"$3\",\"round\":$r,/"
  done
done
