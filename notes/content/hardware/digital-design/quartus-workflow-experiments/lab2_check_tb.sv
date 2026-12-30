// Lab 2's test bench, with two lines that look at every answer.
module lab2_check_tb();
  logic [6:0] HEX0, HEX1, HEX2, HEX3, HEX4, HEX5;
  logic [9:0] LEDR;
  logic [3:0] KEY;
  logic [9:0] SW;

  lab2 dut (.HEX0, .HEX1, .HEX2, .HEX3, .HEX4, .HEX5, .KEY, .LEDR, .SW);

  integer i;
  initial begin
    SW[9:8] = 2'b00;
    for (i = 0; i < 256; i++) begin
      SW[7:0] = i; #10;
      if (LEDR[0] !== (i == 8'h44))
        $error("wrong at %b", SW[7:0]);
    end
  end
endmodule
