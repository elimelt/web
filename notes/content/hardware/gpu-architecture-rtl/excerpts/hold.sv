// sel: the sources read in this cycle
assign done = a_valid && ((a_pend & ~sel) == 3'b000);
assign in_ready = !a_valid || done;
