"""SciPy's values for the drawings beside the entries, for their test. `python3 shapes.py > shapes.json`"""
import json

from scipy import stats as s

LAWS = {
    "bernoulli": s.bernoulli(.3), "binomial": s.binom(12, .3), "hypergeometric": s.hypergeom(20, 6, 12),
    "whole": s.randint(1, 7), "geometric": s.geom(.25), "negative-binomial": s.nbinom(3, .5, loc=3),
    "exponential": s.expon(), "gamma": s.gamma(3), "poisson": s.poisson(3.6), "uniform": s.uniform(2, 3),
    "normal": s.norm(), "laplace": s.laplace(), "chi-square": s.chi2(4), "student-t": s.t(3), "beta": s.beta(3, 6),
    "lognormal": s.lognorm(.8), "pareto": s.pareto(2.5), "cauchy": s.cauchy(),
}
out = {}
for name, law in LAWS.items():
    steps = hasattr(law.dist, "pmf")
    at = [0, 1, 2, 3, 5, 9] if steps else [-2.5, .2, .45, .8, 1.3, 2.7, 4.6]
    out[name] = {"steps": steps, "mean": float(law.mean()), "sd": float(law.std()),
                 "at": at, "f": [float(law.pmf(x) if steps else law.pdf(x)) for x in at]}
out["cauchy"].update(mean=None, sd=None)
print(json.dumps(out, indent=1))
