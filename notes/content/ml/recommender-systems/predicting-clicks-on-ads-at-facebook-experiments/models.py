"""Model builders: logistic regression on one-hot raw features, LightGBM trees,
and the He et al. (2014) hybrid (tree leaf indices one-hot encoded into LR)."""
import numpy as np, pandas as pd, scipy.sparse as sp, lightgbm as lgb
from sklearn.preprocessing import OneHotEncoder
from sklearn.linear_model import LogisticRegression

def raw_design(tr, te, cats, nums):
    mats_tr, mats_te = [], []
    if cats:
        enc = OneHotEncoder(handle_unknown="ignore", min_frequency=1).fit(tr[cats])
        mats_tr.append(enc.transform(tr[cats])); mats_te.append(enc.transform(te[cats]))
    if nums:
        # count features (affinities) get log1p; the signed item feature is used as is
        logc = [c for c in nums if c.startswith("aff_")]
        f = lambda df: np.column_stack([np.log1p(df[c].to_numpy(float)) if c in logc else df[c].to_numpy(float) for c in nums])
        a, b = f(tr), f(te)
        mu, sd = a.mean(0), a.std(0) + 1e-9
        mats_tr.append(sp.csr_matrix((a - mu) / sd)); mats_te.append(sp.csr_matrix((b - mu) / sd))
    return sp.hstack(mats_tr).tocsr(), sp.hstack(mats_te).tocsr()

def tree_frame(df, cats, nums):
    x = df[cats + nums].copy()
    for c in cats:
        x[c] = x[c].astype("category")
    return x

TREE_PARAMS = dict(objective="binary", learning_rate=0.02, num_leaves=4, min_child_samples=200,
                   feature_fraction=0.9, bagging_fraction=0.9, bagging_freq=1, cat_smooth=20,
                   min_data_per_group=50, max_cat_to_onehot=8, verbose=-1, num_threads=1)

def fit_trees(tr, cats, nums, n_trees, seed):
    xtr = tree_frame(tr, cats, nums)
    cat_types = {c: xtr[c].cat.categories for c in cats}
    m = lgb.train({**TREE_PARAMS, "seed": seed}, lgb.Dataset(xtr, tr.click.to_numpy(), categorical_feature=cats or "auto"),
                  num_boost_round=n_trees)
    return m, cat_types

def tree_input(df, cats, nums, cat_types):
    x = df[cats + nums].copy()
    for c in cats:
        x[c] = pd.Categorical(x[c], categories=cat_types[c])
    return x

def leaf_onehot(m, xtr, xte):
    ltr, lte = m.predict(xtr, pred_leaf=True), m.predict(xte, pred_leaf=True)
    enc = OneHotEncoder(handle_unknown="ignore").fit(ltr)
    return enc.transform(ltr).tocsr(), enc.transform(lte).tocsr()

def fit_lr(X, y, C):
    return LogisticRegression(C=C, max_iter=5000, tol=1e-6, solver="lbfgs").fit(X, y)
