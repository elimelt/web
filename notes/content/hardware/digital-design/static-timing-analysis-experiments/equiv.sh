#!/bin/sh
# Prove each hand-written adder equivalent to `a + b` with yosys equiv_* passes.
Y=${YOSYS:-yowasp-yosys}
for K in 1 2; do for W in 8 16 32 64; do
  $Y -q -p "read_verilog adders.v; chparam -set W $W -set KIND 0 top; hierarchy -top top; proc; flatten; opt_clean; rename top gold; design -stash gold; read_verilog adders.v; chparam -set W $W -set KIND $K top; hierarchy -top top; proc; flatten; opt_clean; rename top gate; design -stash gate; design -copy-from gold -as gold gold; design -copy-from gate -as gate gate; equiv_make gold gate eq; hierarchy -top eq; equiv_simple -seq 1; equiv_induct; equiv_status -assert" >/dev/null 2>&1
  echo "KIND=$K W=$W equivalent_to_plus=$([ $? -eq 0 ] && echo yes || echo NO)"
done; done
