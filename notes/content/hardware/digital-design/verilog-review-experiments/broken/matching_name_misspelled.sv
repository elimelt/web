module sub (input logic a, output logic y); assign y = ~a; endmodule
module t; logic aa; logic y; sub u (.a, .y); endmodule
