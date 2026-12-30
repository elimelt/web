// The four charts of the note's first section, one module each.
// All start at n = 0; each is meant to stop when n is 3.

module count_first(          // as drawn: n <- n + 1, then "n = 3?"
    input  logic clk, reset, start,
    output logic ready, output logic [3:0] n);
  enum logic {S_idle, S_run} ps, ns;
  always_ff @(posedge clk) ps <= reset ? S_idle : ns;
  always_comb begin
    ns = ps;
    case (ps)
      S_idle: if (start)  ns = S_run;
      S_run:  if (n == 3) ns = S_idle;
    endcase
  end
  assign ready = (ps == S_idle);
  always_ff @(posedge clk)
    if (ready & start)    n <= 0;
    else if (ps == S_run) n <= n + 1;
endmodule

module count_next(           // test the value on its way in
    input  logic clk, reset, start,
    output logic ready, output logic [3:0] n);
  enum logic {S_idle, S_run} ps, ns;
  logic [3:0] n_next;
  assign n_next = n + 1;
  always_ff @(posedge clk) ps <= reset ? S_idle : ns;
  always_comb begin
    ns = ps;
    case (ps)
      S_idle: if (start)       ns = S_run;
      S_run:  if (n_next == 3) ns = S_idle;
    endcase
  end
  assign ready = (ps == S_idle);
  always_ff @(posedge clk)
    if (ready & start)    n <= 0;
    else if (ps == S_run) n <= n_next;
endmodule

module count_exit(           // add only on the way round
    input  logic clk, reset, start,
    output logic ready, output logic [3:0] n);
  enum logic {S_idle, S_run} ps, ns;
  always_ff @(posedge clk) ps <= reset ? S_idle : ns;
  always_comb begin
    ns = ps;
    case (ps)
      S_idle: if (start)  ns = S_run;
      S_run:  if (n == 3) ns = S_idle;
    endcase
  end
  assign ready = (ps == S_idle);
  always_ff @(posedge clk)
    if (ready & start)              n <= 0;
    else if (ps == S_run && n != 3) n <= n + 1;
endmodule

module count_split(          // give the test a state of its own
    input  logic clk, reset, start,
    output logic ready, output logic [3:0] n);
  enum logic [1:0] {S_idle, S_run, S_test} ps, ns;
  always_ff @(posedge clk) ps <= reset ? S_idle : ns;
  always_comb begin
    ns = ps;
    case (ps)
      S_idle:  if (start) ns = S_run;
      S_run:   ns = S_test;
      S_test:  if (n == 3) ns = S_idle;
               else        ns = S_run;
      default: ns = S_idle;
    endcase
  end
  assign ready = (ps == S_idle);
  always_ff @(posedge clk)
    if (ready & start)    n <= 0;
    else if (ps == S_run) n <= n + 1;
endmodule
