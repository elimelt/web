"""Rank layout of a 4-D device mesh, built with PyTorch's init_device_mesh on
a fake process group (one process plays each rank in turn), compared with the
rank groups Megatron-LM's RankGenerator documents for its order string.

PyTorch: init_device_mesh(shape, names) lays ranks out row-major, so the last
(innermost) name varies fastest and its groups are contiguous ranks.
Megatron-LM (megatron/core/parallel_state.py, generate_masked_orthogonal_rank_groups):
  global_rank = tp_rank + dp_rank * tp_size + pp_rank * tp_size * dp_size
for order "tp-dp-pp", i.e. the leftmost name varies fastest.

Run: python mesh_layout.py --out mesh-layout.json
"""
import argparse
import itertools
import json

import torch
import torch.distributed as dist
from torch.distributed.device_mesh import init_device_mesh
from torch.testing._internal.distributed.fake_pg import FakeStore

GPUS_PER_NODE = 8


def megatron_groups(order, sizes, axis):
    """Rank groups for `axis` under Megatron's convention: the first name in
    `order` has stride 1, each later name the product of the earlier sizes."""
    names = order.split("-")
    strides, acc = {}, 1
    for n in names:
        strides[n] = acc
        acc *= sizes[n]
    others = [n for n in names if n != axis]
    groups = []
    for idx in itertools.product(*[range(sizes[n]) for n in others]):
        base = sum(i * strides[n] for i, n in zip(idx, others))
        groups.append(sorted(base + k * strides[axis] for k in range(sizes[axis])))
    return sorted(groups)


def check_docstring_examples():
    # Both examples are in the docstring of generate_masked_orthogonal_rank_groups.
    a = megatron_groups("tp-pp-dp", dict(tp=2, pp=2, dp=2), "dp")
    assert a == [[0, 4], [1, 5], [2, 6], [3, 7]], a
    b = megatron_groups("tp-dp-pp", dict(tp=2, dp=3, pp=4), "dp")
    assert [0, 2, 4] in b and [1, 3, 5] in b and [19, 21, 23] in b, b
    return True


def torch_groups(shape, names, world):
    """For every rank, init a fake process group, build the mesh, and read each
    axis's group; returns axis -> sorted list of distinct groups."""
    out = {n: set() for n in names}
    for r in range(world):
        dist.init_process_group("fake", rank=r, world_size=world, store=FakeStore())
        mesh = init_device_mesh("cpu", shape, mesh_dim_names=names)
        for n in names:
            out[n].add(tuple(mesh[n].mesh.flatten().tolist()))
        if r == 0:
            flat = mesh["dp", "cp"]._flatten("dp_cp")
            out_flat = tuple(flat.mesh.flatten().tolist())
        dist.destroy_process_group()
    return {n: sorted(list(g) for g in v) for n, v in out.items()}, out_flat


def node_span(group):
    return len({r // GPUS_PER_NODE for r in group})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    check_docstring_examples()
    # torchtitan's dense mesh order, without dp_replicate: pp, dp(=dp_shard), cp, tp
    names = ("pp", "dp", "cp", "tp")
    sizes = dict(pp=2, dp=2, cp=2, tp=8)
    world = 64
    tg, flat_dp_cp = torch_groups(tuple(sizes[n] for n in names), names, world)
    # Megatron's default "tp-cp-ep-dp-pp" with ep=1 is "tp-cp-dp-pp": the reverse of names
    mg = {n: megatron_groups("tp-cp-dp-pp", sizes, n) for n in names}
    same = {n: tg[n] == mg[n] for n in names}
    # Llama 3's order [TP, CP, PP, DP]: TP innermost, DP outermost
    llama = {n: megatron_groups("tp-cp-pp-dp", sizes, n) for n in names}
    res = dict(
        sizes=sizes,
        world=world,
        torch_equals_megatron=same,
        torch_first_groups={n: tg[n][0] for n in names},
        dp_cp_flattened_rank0=list(flat_dp_cp),
        nodes_spanned={n: sorted({node_span(g) for g in tg[n]}) for n in names},
        llama_order_first_groups={n: llama[n][0] for n in names},
        llama_order_nodes_spanned={n: sorted({node_span(g) for g in llama[n]}) for n in names},
        megatron_docstring_examples_reproduced=True,
        torch=torch.__version__,
    )
    with open(a.out, "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
