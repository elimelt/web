assign ready[gw] = run && has_instr[gw]
    && !pending[gw][f_a(ins[gw])]
    && !pending[gw][f_b(ins[gw])]
    && !pending[gw][f_c(ins[gw])]
    && !pending[gw][f_d(ins[gw])];
