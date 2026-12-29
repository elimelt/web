// Majority from twelve transistors: five nMOS pull "no" down when two inputs
// are 1, five pMOS in the same arrangement pull it up when two are 0, and an
// inverter follows. A tranif conducts both ways, as a transistor does.
// Run: iverilog -o m mirror.v && vvp m > mirror.txt
module mirror(input a, b, c, output m);
  supply1 one; supply0 zero;
  wire no, u, v, x, y;
  tranif0 (u, one, c); tranif0 (no, u, a);
  tranif0 (v, one, a); tranif0 (v, one, c); tranif0 (no, v, b);
  tranif1 (no, x, a); tranif1 (x, zero, c);
  tranif1 (no, y, b); tranif1 (y, zero, a); tranif1 (y, zero, c);
  pmos (m, one, no); nmos (m, zero, no);
endmodule

module test;
  reg a, b, c;
  wire m;
  integer i;
  mirror dut(a, b, c, m);
  initial begin
    $display("abc no m x u");
    for (i = 0; i < 8; i = i + 1) begin
      {a, b, c} = i;
      #1 $display("%b%b%b %b %b %b %b", a, b, c, dut.no, m, dut.x, dut.u);
      if (m !== ((a & b) | (a & c) | (b & c))) $fatal(1, "wrong");
    end
  end
endmodule
