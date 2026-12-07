"""Solve netlib LPs (scipy's benchmark .npz copies) with HiGHS: dual simplex,
primal simplex and interior point (IPX, with crossover). Prints one JSON line
per (problem, method, run).

usage: python -I netlib_highs.py DATA_DIR RUNS METHODS PROB [PROB ...]
  METHODS is a comma-separated subset of dual,primal,ipm.
"""
import io, json, pickle, sys, time, zipfile
import numpy as np
import scipy.sparse as sp
import highspy
from numpy.lib import format as npf

class SafeUnpickler(pickle.Unpickler):
    """Object arrays of None/float bounds; refuse anything else."""
    OK = {("numpy.core.multiarray", "_reconstruct"), ("numpy._core.multiarray", "_reconstruct"),
          ("numpy", "ndarray"), ("numpy", "dtype")}
    def find_class(self, mod, name):
        if (mod, name) in self.OK:
            return super().find_class(mod, name)
        raise pickle.UnpicklingError(f"blocked {mod}.{name}")

def read(z, key):
    raw = z.read(key + ".npy")
    f = io.BytesIO(raw)
    v = npf.read_magic(f)
    _, _, dt = npf.read_array_header_1_0(f) if v == (1, 0) else npf.read_array_header_2_0(f)
    return SafeUnpickler(f).load() if dt.hasobject else npf.read_array(io.BytesIO(raw))

def load(path):
    with zipfile.ZipFile(path) as z:
        d = {k: read(z, k) for k in ["c", "A_ub", "b_ub", "A_eq", "b_eq", "bounds", "obj"]}
    n = d["c"].shape[0]
    lo, hi = np.zeros(n), np.full(n, np.inf)
    b = np.asarray(d["bounds"])
    if b.size:
        b = b.reshape(-1, 2)
        lo = np.array([-np.inf if v is None else float(v) for v in b[:, 0]])
        hi = np.array([np.inf if v is None else float(v) for v in b[:, 1]])
    A_ub = np.asarray(d["A_ub"], dtype=float).reshape(-1, n)
    A_eq = np.asarray(d["A_eq"], dtype=float).reshape(-1, n)
    A = sp.vstack([sp.csr_matrix(A_ub), sp.csr_matrix(A_eq)]).tocsc()
    rlo = np.concatenate([np.full(A_ub.shape[0], -np.inf), np.asarray(d["b_eq"], float).ravel()])
    rhi = np.concatenate([np.asarray(d["b_ub"], float).ravel(), np.asarray(d["b_eq"], float).ravel()])
    return dict(c=np.asarray(d["c"], float), A=A, rlo=rlo, rhi=rhi, lo=lo, hi=hi, opt=float(d["obj"]))

METHODS = {
    "dual": {"solver": "simplex", "simplex_strategy": 1},
    "primal": {"solver": "simplex", "simplex_strategy": 4},
    "ipm": {"solver": "ipx", "run_crossover": "on"},
}

def build(p):
    lp = highspy.HighsLp()
    m, n = p["A"].shape
    lp.num_col_, lp.num_row_ = n, m
    lp.col_cost_, lp.col_lower_, lp.col_upper_ = p["c"], p["lo"], p["hi"]
    lp.row_lower_, lp.row_upper_ = p["rlo"], p["rhi"]
    lp.a_matrix_.format_ = highspy.MatrixFormat.kColwise
    lp.a_matrix_.start_, lp.a_matrix_.index_, lp.a_matrix_.value_ = p["A"].indptr, p["A"].indices, p["A"].data
    return lp

def solve(p, method, presolve):
    h = highspy.Highs()
    h.setOptionValue("output_flag", False)
    h.setOptionValue("threads", 1)
    h.setOptionValue("parallel", "off")
    h.setOptionValue("presolve", "on" if presolve else "off")
    h.setOptionValue("time_limit", 120.0)
    for k, v in METHODS[method].items():
        h.setOptionValue(k, v)
    h.passModel(build(p))
    t0 = time.perf_counter()
    h.run()
    wall = time.perf_counter() - t0
    info = h.getInfo()
    out = dict(status=h.modelStatusToString(h.getModelStatus()), obj=info.objective_function_value,
               simplex_it=info.simplex_iteration_count, ipm_it=info.ipm_iteration_count,
               crossover_it=info.crossover_iteration_count, highs_time=h.getRunTime(), wall=wall)
    return out

def presolved_size(p):
    """Rows and columns left after HiGHS presolve (no solve)."""
    h = highspy.Highs()
    h.setOptionValue("output_flag", False)
    h.setOptionValue("threads", 1)  # the first Highs fixes the thread pool size
    h.passModel(build(p))
    h.presolve()
    pl = h.getPresolvedLp()
    return pl.num_row_, pl.num_col_

if __name__ == "__main__":
    data, runs, methods, probs = sys.argv[1], int(sys.argv[2]), sys.argv[3].split(","), sys.argv[4:]
    presolve = True
    for name in probs:
        p = load(f"{data}/{name}.npz")
        m, n = p["A"].shape
        pm, pn = presolved_size(p)
        for method in methods:
            for r in range(runs):
                res = solve(p, method, presolve)
                rel = abs(res["obj"] - p["opt"]) / max(1.0, abs(p["opt"]))
                print(json.dumps(dict(prob=name, m=m, n=n, nnz=int(p["A"].nnz), opt=p["opt"], method=method,
                                      run=r, presolve=presolve, pre_m=pm, pre_n=pn, relerr=rel, **res)), flush=True)
