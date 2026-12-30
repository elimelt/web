module seg_a(input  logic [3:0] bcd,
             output logic       a);
  always_comb
    case (bcd)
      0, 2, 3, 5, 6, 7, 8, 9: a = 1'b1;
      1, 4:                   a = 1'b0;
      default:                a = 1'bx;
    endcase
endmodule
