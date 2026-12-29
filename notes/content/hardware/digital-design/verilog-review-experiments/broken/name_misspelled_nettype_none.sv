`default_nettype none
module sub (input logic a, output logic y); assign y = ~a; endmodule
module t; logic sel; logic y; sub u (.a(sle), .y(y)); endmodule
