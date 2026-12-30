# a0 = c, a1 = a, a2 = b
# a3 = t, a4 = n
choose_rvv:
    vsetvli t0, a4, e32, m1, ta, mu
    vle32.v v1, (a1)
    vle32.v v2, (a2)
    vmslt.vx v0, v1, a3
    vsub.vv v3, v1, v2
    vadd.vv v3, v1, v2, v0.t
    vse32.v v3, (a0)
    sub  a4, a4, t0
    slli t0, t0, 2
    add  a0, a0, t0
    add  a1, a1, t0
    add  a2, a2, t0
    bnez a4, choose_rvv
    ret
