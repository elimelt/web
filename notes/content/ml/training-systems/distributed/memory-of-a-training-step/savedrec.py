"""Records every tensor autograd saves, attributed to the lab() label active
when it was saved, and deduplicated by storage: a storage saved by several
operations (one input feeding Q, K and V projections, or Q, K and V as views
of one QKV output) is counted once, under the first operation that saved it.
Parameters and module buffers are reported separately, since they are not
activations."""
import collections

import torch
from torch.utils._python_dispatch import TorchDispatchMode
from torch.utils._pytree import tree_flatten

import model as M


class _CastSpy(TorchDispatchMode):
    """Marks storages produced by casting a parameter (autocast's weight copies)."""

    def __init__(self, param_ptrs):
        super().__init__()
        self.param_ptrs, self.copies = param_ptrs, set()

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        out = func(*args, **(kwargs or {}))
        if func is torch.ops.aten._to_copy.default and isinstance(args[0], torch.Tensor):
            if args[0].untyped_storage().data_ptr() in self.param_ptrs:
                self.copies.add(out.untyped_storage().data_ptr())
        return out


class SavedRecorder:
    def __init__(self, module):
        self.params = {p.untyped_storage().data_ptr() for p in module.parameters()}
        self.buffers = {b.untyped_storage().data_ptr() for b in module.buffers()}
        self.seen = {}  # storage ptr -> (label, nbytes, kind, dtype, shape)
        self.spy = _CastSpy(self.params)

    def pack(self, t):
        st = t.untyped_storage()
        ptr = st.data_ptr()
        if ptr not in self.seen:
            if ptr in self.params:
                kind = "parameter"
            elif ptr in self.buffers:
                kind = "buffer"
            elif ptr in self.spy.copies:
                kind = "weight copy"
            else:
                kind = "activation"
            # Keep a reference so the storage (and its address) stays unique.
            self.seen[ptr] = (M.LABEL[-1], st.nbytes(), kind, str(t.dtype).replace("torch.", ""), tuple(t.shape), t)
        return t

    def __enter__(self):
        self._hooks = torch.autograd.graph.saved_tensors_hooks(self.pack, lambda t: t)
        self._hooks.__enter__()
        self.spy.__enter__()
        return self

    def __exit__(self, *exc):
        self.spy.__exit__(*exc)
        self._hooks.__exit__(*exc)

    def by_label(self, kind="activation"):
        out = collections.OrderedDict()
        for lab, nb, k, *_ in self.seen.values():
            if k == kind:
                out[lab] = out.get(lab, 0) + nb
        return out

    def total(self, kind="activation"):
        return sum(nb for _, nb, k, *_ in self.seen.values() if k == kind)

    def rows(self):
        return [dict(label=l, bytes=nb, kind=k, dtype=dt, shape=list(sh)) for l, nb, k, dt, sh, _ in self.seen.values()]
