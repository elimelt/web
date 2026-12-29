// The mux with the extra product I & J. Yosys drops it:
//   yosys -p "read_verilog -sv three_products.sv; synth; \
//     abc -g AND,OR,NAND,NOR; opt_clean; stat; write_verilog"
// Yosys 0.33: 3 NAND and 1 NOT, V = ~(~(J & ~SEL) & ~(I & SEL))
module three_products(input logic SEL, I, J, output logic V);
    assign V = (I & SEL) | (~SEL & J) | (I & J);
endmodule
