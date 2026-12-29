# Sequential logic, checks

- `closing-ring.v`: the two-ring flip-flop, one gate delay = 20 ticks. `closing-ring.txt` is what the page's figure is tested against;
  the other two have a nearly instant (1 tick) and a slow (40 ticks) clock inverter.
  Each line: D's old value, when D changes, every change of the first ring's output (`r`) and of Q (`q`), Q at the end.

    iverilog -g2012 -s sweep -Psweep.SHUT=20 -o /tmp/ring closing-ring.v && vvp -n /tmp/ring > closing-ring.txt

- `register.sv`: the register shown on the page, with its test bench.

    iverilog -g2012 -s register_test -o /tmp/reg register.sv && vvp -n /tmp/reg
