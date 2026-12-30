// What the text says about blocks, assignments and printing.
module blocks;
  logic clk = 0;
  always #5 clk = ~clk;

  logic a = 0, b = 1, c = 0, d = 1;
  always_ff @(posedge clk) if ($time < 10) begin a <= b; b <= a; end
  always @(posedge clk)    if ($time < 10) begin c = d; d = c; end

  logic y_star, y_comb;
  always @(*) y_star = 1'b1;
  always_comb y_comb = 1'b1;

  logic k = 1, p = 1, f_star, f_comb;
  function logic f(input logic v); f = v & k; endfunction
  always @(*) f_star = f(p);
  always_comb f_comb = f(p);

  logic g = 0, h = 0, short_list, full_list;
  always @(g)      short_list = g & h;
  always @(g or h) full_list  = g & h;

  logic q = 0;
  always_ff @(posedge clk) if ($time < 10) begin
    q <= 1;
    $display("$display right after q <= 1: %b", q);
    $strobe ("$strobe right after q <= 1:  %b", q);
  end

  logic no_start;                 // a clock that was never given a value
  always #5 no_start = ~no_start;

  logic never_reset, late = 1;    // registers without a usable reset
  always_ff @(posedge clk) never_reset <= ~never_reset;

  logic rst = 1, sync_q, async_q, async_edge, rst2 = 0;
  always_ff @(posedge clk) if (rst) sync_q <= 0;
  always_ff @(posedge clk or posedge rst)  if (rst)  async_q <= 0;
  always_ff @(posedge clk or posedge rst2) if (rst2) async_edge <= 0;

  logic rst_n = 1, low_q;         // active-low, asynchronous
  always_ff @(posedge clk or negedge rst_n) if (!rst_n) low_q <= 0;

  typedef enum logic [2:0] {S0 = 3'b001, S1 = 3'b010, S2 = 3'b100} state_t;
  state_t ps;
  logic [2:0] code = 3'b010;

  logic [7:0] mem [0:3];
  initial $readmemh("rom.hex", mem);

  wire two_drivers, nobody;
  assign two_drivers = 1'b0;
  assign two_drivers = 1'b1;

  logic [7:0] av, u = 200, v = 100;
  logic x1 = 1'bx, checked;
  int   turns = 0;

  initial begin
    #1 rst2 = 1; rst_n = 0;
    #1 $display("before any clock edge: sync reset %b, async reset that starts at 1 %b, async reset that rises %b",
                sync_q, async_q, async_edge);
    $display("active-low reset that falls: %b", low_q);
    ps = state_t'(code); $display("state_t'(3'b010) is %s", ps.name());
    $display("1'bx ? 1011 : 0011 is %b", 1'bx ? 4'b1011 : 4'b0011);
    $display("rom.hex, two words for four: %h %h %h %h", mem[0], mem[1], mem[2], mem[3]);
    p = 0; #1 p = 1; #1 k = 0;
    #4 $display("a <= b; b <= a;  gives a=%b b=%b", a, b);
    $display("c = d;  d = c;   gives c=%b d=%b", c, d);
    $display("constant: always @(*) %b, always_comb %b", y_star, y_comb);
    $display("function reads k, k now 0: always @(*) %b, always_comb %b", f_star, f_comb);
    g = 1; #1 h = 1; #1
    $display("g & h with both 1: @(g) %b, @(g or h) %b", short_list, full_list);
    $display("two drivers %b, no driver %b", two_drivers, nobody);
    av = (u + v) / 2;  $display("(200 + 100) / 2  into 8 bits %0d", av);
    av = (u + v) >> 1; $display("(200 + 100) >> 1 into 8 bits %0d", av);
    if (x1) $display("if (x): then"); else $display("if (x): else");
    case (x1) 1'b0: $display("case (x): 0"); 1'b1: $display("case (x): 1");
      default: $display("case (x): default"); endcase
    if (x1 != 1)  $display("x != 1:  reported"); else $display("x != 1:  passes unnoticed");
    if (x1 !== 1) $display("x !== 1: reported"); else $display("x !== 1: passes unnoticed");
    casez (4'b1011) 4'b1???: $display("casez 1???: match"); default: $display("casez 1???: no match"); endcase
    case  (4'b1011) 4'b1???: $display("case  1???: match"); default: $display("case  1???: no match"); endcase
    for (logic [2:0] i = 0; i < 8 && turns < 100; i++) turns++;
    $display("3-bit i < 8: stopped by hand after %0d turns", turns);
    $display("8'd200 with %%d [%d] %%0d [%0d] %%h [%h]", u, u, u);
    $monitor("first  $monitor: g=%b", g); #1 g = ~g;
    #1 $monitor("second $monitor: h=%b", h); #1 g = ~g; #1 h = ~h;
    #100 $display("after 100 more: unstarted clock %b, unreset toggle %b", no_start, never_reset);
    $finish(0);
  end
endmodule
