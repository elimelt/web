// One cell of an output-stationary systolic array. `a` flows rightward,
// `b` flows downward, and `c_out` accumulates a*b locally across cycles.
// In a grid, feed the rows of A from the left and the columns of B from
// the top, each delayed by its row or column index, and read each cell's
// sum once all operands have passed through. Operands are unsigned.
module systolic_mac_cell #(
    parameter int WIDTH = 16,
    parameter int ACC_WIDTH = 32
)(
    input  logic                    clk,
    input  logic                    rst_n,
    input  logic                    clear_acc,
    input  logic [WIDTH-1:0]        a_in,
    input  logic [WIDTH-1:0]        b_in,
    output logic [WIDTH-1:0]        a_out,
    output logic [WIDTH-1:0]        b_out,
    output logic [ACC_WIDTH-1:0]    c_out
);
  logic [ACC_WIDTH-1:0] acc;
  logic [ACC_WIDTH-1:0] product;

  assign product = ACC_WIDTH'(a_in) * ACC_WIDTH'(b_in);

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      a_out <= '0;
      b_out <= '0;
      acc   <= '0;
    end else begin
      a_out <= a_in;  // forward operand rightward, one cycle later
      b_out <= b_in;  // forward operand downward, one cycle later
      acc   <= clear_acc ? product : acc + product;
    end
  end

  assign c_out = acc;
endmodule
