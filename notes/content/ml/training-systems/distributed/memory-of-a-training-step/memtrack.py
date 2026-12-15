"""A timeline of live tensor memory over one training step, by category.

Timeline is a TorchDispatchMode: after every aten operation it registers each
new output storage with a weak-reference callback that fires when the storage
is freed, and it samples the live bytes after every operation and every free.
On CPU there is no caching allocator, so live storage bytes are the bytes the
allocator holds for tensors (up to its 64-byte alignment). Memory a kernel
allocates and frees internally, without returning it as an output, is not seen.

Categories, decided when a sample is taken:
  param    a model parameter
  grad     the current .grad of a parameter
  opt      optimizer state (Adam's exp_avg, exp_avg_sq, step)
  wcopy    a cast copy of a parameter (autocast's BF16 weight copies)
  act      created during the forward pass and still alive
  recomp   created by recomputation (activation checkpointing) during backward
  temp     anything else: activation gradients, weight gradients before they
           are accumulated, loss, optimizer intermediates
"""
import weakref

import torch
from torch.utils._python_dispatch import TorchDispatchMode
from torch.utils._pytree import tree_flatten

import model as M

CATS = ["param", "opt", "grad", "wcopy", "act", "recomp", "temp"]
PHASES = ["zero_grad", "forward", "backward", "optimizer"]


def _storages(obj):
    for t in tree_flatten(obj)[0]:
        if isinstance(t, torch.Tensor):
            yield t.untyped_storage()


class Timeline(TorchDispatchMode):
    def __init__(self, model, opt):
        super().__init__()
        self.model, self.opt = model, opt
        self.live = {}  # key -> [nbytes, base category, weakref]
        self.base_tot = dict.fromkeys(CATS, 0)
        self.phase = "zero_grad"
        self.recomputing = False
        self.layer = -1
        self.label = ""
        self.samples = []  # (phase, layer, recomputing, label, op, totals dict, total)
        self.param_keys = set()
        self.opt_keys = set()
        for p in model.parameters():
            self._add(p.untyped_storage(), "param")
        for st in opt.state.values():
            for v in st.values():
                if isinstance(v, torch.Tensor):
                    self._add(v.untyped_storage(), "opt")
        self.param_keys = {k for k, v in self.live.items() if v[1] == "param"}
        self.opt_keys = {k for k, v in self.live.items() if v[1] == "opt"}
        for p in model.parameters():
            if p.grad is not None:
                self._add(p.grad.untyped_storage(), "grad")
        self.refresh_grads()

    # Bookkeeping -------------------------------------------------------
    def _add(self, st, cat):
        nb = st.nbytes()
        if nb == 0:
            return
        key = st._cdata
        if key in self.live:
            return
        ref = weakref.ref(st, lambda _r, key=key: self._free(key))
        self.live[key] = [nb, cat, ref]
        self.base_tot[cat] += nb

    def _free(self, key):
        # Runs while a storage is being deallocated: touch no tensor here,
        # only the bookkeeping (the cached set of gradient storages).
        ent = self.live.pop(key, None)
        if ent is not None:
            self.base_tot[ent[1]] -= ent[0]
            self._sample("(free)", refresh=False)

    def refresh_grads(self):
        self.grad_keys = {p.grad.untyped_storage()._cdata for p in self.model.parameters() if p.grad is not None}

    def totals(self):
        tot = dict(self.base_tot)
        for key in self.grad_keys:
            ent = self.live.get(key)
            if ent is None:
                continue
            tot[ent[1]] -= ent[0]
            tot["grad"] += ent[0]
        return tot

    def _sample(self, op, refresh=True):
        if refresh:
            self.refresh_grads()
        tot = self.totals()
        total = sum(v[0] for v in self.live.values())  # independent of the categories
        if self.phase == "backward" and not self.recomputing:
            node = torch._C._current_autograd_node()
            label = node.name() if node is not None else "-"
        else:
            label = M.LABEL[-1]
        self.samples.append((self.phase, self.layer, self.recomputing, label, op, tot, total))

    # Dispatch ----------------------------------------------------------
    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        out = func(*args, **(kwargs or {}))
        if func is torch.ops.aten._to_copy.default and isinstance(args[0], torch.Tensor) and args[0].untyped_storage()._cdata in self.param_keys:
            cat = "wcopy"
        elif self.phase == "forward":
            cat = "act"
        elif self.recomputing:
            cat = "recomp"
        else:
            cat = "temp"
        for st in _storages(out):
            self._add(st, cat)
        self._sample(func.__name__ if hasattr(func, "__name__") else str(func))
        return out

    # Hooks the runner installs on the model ---------------------------
    def install(self, blocks):
        handles = []
        for i, blk in enumerate(blocks):
            def pre(mod, args, i=i):
                self.layer = i
                if self.phase == "backward":
                    self.recomputing = True

            def post(mod, args, out, i=i):
                # always_call: non-reentrant checkpoint stops a recomputation
                # early by raising once every needed tensor exists, so the
                # block's forward may not return during backward.
                if self.phase == "backward":
                    self.recomputing = False
                    return
                if isinstance(out, torch.Tensor) and out.requires_grad:
                    # Fires when the gradient of this block's output is
                    # computed, i.e. when the backward of block i begins.
                    out.register_hook(lambda g, i=i: self._enter_layer(i))

            handles.append(blk.register_forward_pre_hook(pre))
            handles.append(blk.register_forward_hook(post, always_call=True))
        return handles

    def _enter_layer(self, i):
        self.layer = i
