// Two ways to ask Yosys 0.33 to keep the third product.
//   yosys -p "read_verilog -sv keep_products.sv; synth -top T; \
//     write_verilog -noattr"      with T = keep_wire, keep_gates

// The gate c survives, but nothing reads it: V = SEL ? I : J.
module keep_wire(input logic SEL, I, J, output logic V);
    (* keep *) logic c;
    assign c = I & J;
    assign V = (I & SEL) | (~SEL & J) | c;
endmodule

(* keep_hierarchy *)
module and_gate(input logic a, b, output logic y);
    assign y = a & b;
endmodule

// All three gates survive, and V is the OR of all three.
module keep_gates(input logic SEL, I, J, output logic V);
    logic x, y, z;
    and_gate g0 (I, SEL, x);
    and_gate g1 (~SEL, J, y);
    and_gate g2 (I, J, z);
    assign V = x | y | z;
endmodule
