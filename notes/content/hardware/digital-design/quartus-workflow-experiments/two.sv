// A stand-in: Lab 2's own two.sv is lost. The waveform shows
// that out is 1 when the four inputs spell 0100, which is 4.
module two (output logic out, input logic i0, i1, i2, i3);
  assign out = ~i3 & i2 & ~i1 & ~i0;
endmodule
