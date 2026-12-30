// Every change from one input to another, and whether V
// moved when it shouldn't have. Then the usual test bench:
// count from 000 to 111, look at V before the next step.
module changes_tb;
    logic SEL, I, J, V;
    MUX2 dut (.*);
    int moves = 0, right = 0;
    logic was;
    always @(V) moves++;
    initial begin
        for (int a = 0; a < 8; a++)
            for (int b = 0; b < 8; b++) if (a != b) begin
                {SEL, I, J} = a; #10;
                was = V; moves = 0;
                {SEL, I, J} = b; #10;
                $display("%03b %03b %0d %s", a[2:0], b[2:0], moves,
                         moves > (was != V) ? "pulse" : "clean");
            end
        {SEL, I, J} = 0; #10;
        moves = 0;
        for (int i = 0; i < 8; i++) begin
            {SEL, I, J} = i; #10;
            right += V == (SEL ? I : J);
        end
        $display("counting: %0d of 8 right, V moved %0d times", right, moves);
        $finish;
    end
endmodule
