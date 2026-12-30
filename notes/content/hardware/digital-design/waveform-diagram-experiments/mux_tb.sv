// The run drawn on the page: I = J = 1, SEL falls at 10 ns
// and rises at 20 ns. One line whenever a signal changes.
module mux_tb;
    logic SEL, I, J, V;
    MUX2 dut (.*);
    initial begin
        $monitor("%2t SEL=%b I=%b J=%b SELN=%b w=%b VN=%b V=%b",
                 $time, SEL, I, J, dut.SELN, dut.G2.w, dut.VN, V);
        SEL = 1; I = 1; J = 1;
        #10 SEL = 0;
        #10 SEL = 1;
        #10 $finish;
    end
endmodule
