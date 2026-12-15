"""A per-GPU memory and step-time model for a dense or MoE transformer trained
with tensor (TP, with sequence parallelism), context (CP), pipeline (PP), data
(DP, with a ZeRO stage) and expert (EP) parallelism.

It is a model: every quantity is computed from closed forms stated below, and
nothing in it is measured. measure_mesh.py checks its memory and
communication terms against real tensors and collectives on 4 CPU processes;
make_fixtures.py writes the grid the browser figure's TypeScript port is
tested against.

Conventions
-----------
* Sizes are bytes, times seconds, rates per second. "Sent" volumes are bytes
  one GPU puts on its links under ring algorithms: AllGather and
  ReduceScatter send (n-1)/n of the full buffer, AllReduce 2(n-1)/n.
* world = tp * cp * pp * dp. The dense data-parallel group (FSDP / ZeRO
  sharding, gradient reduction) is dp * cp, as in torchtitan's
  resolve_fsdp_mesh (shard over dp_shard and cp) and Megatron's "dp-cp"
  group. Expert layers use expert TP = tp (Megatron's default
  expert_tensor_parallel_size), EP = ep, and expert data parallelism
  edp = dp * cp / ep.
* Mesh order, innermost (stride 1) first: tp, cp, then dp and pp in the
  order given by `order` ("dp-pp": PP outermost, torchtitan and Megatron;
  "pp-dp": DP outermost, Llama 3). EP has stride tp.
* A group stays on NVLink when stride * size <= gpus_per_node; otherwise its
  bandwidth is the per-GPU network bandwidth and each step pays alpha_ib.
"""
from __future__ import annotations

import math

# --------------------------------------------------------------------------
# Hardware. H100 SXM in a DGX H100: 989 TFLOP/s dense BF16, 900 GB/s NVLink
# per GPU over both directions (450 GB/s each way), one 400 Gb/s ConnectX-7
# per GPU (50 GB/s each way). Per-step latencies are NCCL's tuner constants
# for the Simple protocol (3.4 us per NVLink ring step, 14 us per network
# step; src/graph/tuning.cc). capacity is 80e9 bytes.
GPUS = {
    "h100": dict(name="H100 SXM 80 GB", peak=989e12, capacity=80e9, nvl_bw=450e9, ib_bw=50e9,
                 alpha_nvl=3.4e-6, alpha_ib=14e-6, gpus_per_node=8),
    # DeepSeek-V3 (Section 3.2.2) gives 160 GB/s NVLink and 50 GB/s IB for its
    # H800 cluster. Compute and capacity are assumed equal to the H100 SXM.
    "h800": dict(name="H800 (DeepSeek-V3 links)", peak=989e12, capacity=80e9, nvl_bw=160e9, ib_bw=50e9,
                 alpha_nvl=3.4e-6, alpha_ib=14e-6, gpus_per_node=8),
}

# --------------------------------------------------------------------------
# Models. Llama 3: Table 3 of "The Llama 3 Herd of Models". DeepSeek-V3:
# Section 4.2 of its technical report, plus intermediate_size = 18432 for the
# three dense layers and vocab_size = 129280 from the released config.json.
# MLA is expressed through its parameter count and the per-head dims after
# up-projection (q, k: 128 x 192; v, o: 128 x 128) plus its latents.


def _mla_params(h=7168, nh=128, q_lora=1536, kv_lora=512, rope=64, nope=128, v=128):
    return (h * q_lora + q_lora + q_lora * nh * (nope + rope) + h * (kv_lora + rope) + kv_lora
            + kv_lora * nh * (nope + v) + nh * v * h)


MODELS = {
    "llama3-8b": dict(name="Llama 3 8B", L=32, h=4096, n_heads=32, n_kv=8, d_qk=128, d_v=128, ffn=14336, V=128000),
    "llama3-70b": dict(name="Llama 3 70B", L=80, h=8192, n_heads=64, n_kv=8, d_qk=128, d_v=128, ffn=28672, V=128000),
    "llama3-405b": dict(name="Llama 3 405B", L=126, h=16384, n_heads=128, n_kv=8, d_qk=128, d_v=128, ffn=53248, V=128000),
    "deepseek-v3": dict(name="DeepSeek-V3 (671B, 37B active)", L=61, h=7168, n_heads=128, n_kv=128, d_qk=192, d_v=128,
                        ffn=18432, V=129280, attn_params=_mla_params(), attn_act_extra=1536 + 512 + 64, mla_recompute=True,
                        moe=dict(n_dense=3, n_routed=256, n_shared=1, top_k=8, ffn_e=2048, node_limit=4)),
}

# Bytes per parameter: weights, gradients, optimizer state including any FP32
# master copy, and gradient elements on the wire.
PRECISIONS = {
    # ZeRO's mixed-precision Adam: 2 + 2 + 12.
    "bf16": dict(name="BF16 mixed precision, FP32 Adam", w=2, g=2, o=12, gc=4, act=2, fp8=False),
    # DeepSeek-V3 Section 3.3: FP32 master weights and gradients, BF16 Adam moments, FP8 GEMMs.
    # Section 3.3 also caches activations in FP8; here only the routed experts' inputs.
    "fp8-dsv3": dict(name="FP8 GEMMs, FP32 master and grads, BF16 moments", w=2, g=4, o=8, gc=4, act=2, fp8=True,
                     fp8_expert_inputs=True),
    # Plain FP32 Adam, for the CPU measurement.
    "fp32": dict(name="FP32 Adam", w=4, g=4, o=8, gc=4, act=4, fp8=False),
}

DEFAULTS = dict(
    gpu="h100", model="llama3-8b", precision="bf16", world=64, tp=1, cp=1, pp=1, ep=1,
    seq=8192, global_batch=256, micro_batch=1, zero=1, recompute="selective", schedule="1f1b", v=1,
    order="dp-pp", efficiency=0.55, tp_style="megatron", stage_layers=None, overlap_ep=False,
)


# --------------------------------------------------------------------------
# Model arithmetic


def derived(mc):
    m = dict(mc)
    m.setdefault("moe", None)
    m["q_dim"] = m["n_heads"] * m["d_qk"]
    m["k_dim"] = m["n_kv"] * m["d_qk"]
    m["v_dim"] = m["n_kv"] * m["d_v"]
    m["o_dim"] = m["n_heads"] * m["d_v"]
    if "attn_params" not in m:
        m["attn_params"] = m["h"] * (m["q_dim"] + m["k_dim"] + m["v_dim"]) + m["o_dim"] * m["h"]
    m.setdefault("attn_act_extra", 0)
    h = m["h"]
    m["dense_layer"] = m["attn_params"] + 3 * h * m["ffn"] + 2 * h
    moe = m["moe"]
    if moe:
        m["moe_shared"] = m["attn_params"] + moe["n_shared"] * 3 * h * moe["ffn_e"] + h * moe["n_routed"] + 2 * h
        m["moe_experts"] = moe["n_routed"] * 3 * h * moe["ffn_e"]
    return m


def is_moe_layer(m, i):
    return bool(m["moe"]) and i >= m["moe"]["n_dense"]


def total_params(mc):
    m = derived(mc)
    n = 2 * m["V"] * m["h"] + m["h"]
    for i in range(m["L"]):
        n += (m["moe_shared"] + m["moe_experts"]) if is_moe_layer(m, i) else m["dense_layer"]
    return n


def flops_per_token(mc, seq):
    """Model FLOPs per token for forward and backward: 6 x (matmul parameters
    touched per token, output head included, input embedding excluded) plus
    PaLM's attention term 6 * seq * n_heads * (d_qk + d_v) per layer (the
    12 L H Q T of Chowdhery et al. when d_qk = d_v; causal masking not
    halved). Returns (matmul part, attention part)."""
    m = derived(mc)
    h = m["h"]
    mat = 0
    for i in range(m["L"]):
        if is_moe_layer(m, i):
            moe = m["moe"]
            mat += m["moe_shared"] + moe["top_k"] * 3 * h * moe["ffn_e"]
        else:
            mat += m["dense_layer"]
    mat += m["V"] * h  # output head
    attn = 6 * seq * m["n_heads"] * (m["d_qk"] + m["d_v"]) * m["L"]
    return 6 * mat, attn


def layer_split(L, pp, override=None):
    if override and len(override) == pp and sum(override) == L:
        return list(override)
    base, extra = divmod(L, pp)
    return [base + (1 if i < extra else 0) for i in range(pp)]


# --------------------------------------------------------------------------
# Activations


def act_per_token(m, moe_layer, tp, prec, tp_style="megatron", recompute="none"):
    """Bytes saved for backward per token of one layer on one GPU.

    Megatron-style TP + sequence parallelism: every tensor is divided by tp
    (linear inputs are saved sequence-sharded and re-gathered in backward).

    recompute="none" saves two norm inputs (h each), two linear inputs (h
    each), q, k, v and the attention output (FlashAttention also keeps an FP32
    log-sum-exp per head), and for an eager SwiGLU MLP the gate, silu(gate),
    up and their product (4 f). An MoE layer saves, per routed copy, the
    expert input (h) and the same 4 f_e, and FP32 router logits.

    recompute="selective" recomputes norms and elementwise activations in
    backward (no matmul is recomputed): it keeps only the matmul inputs and
    FlashAttention's tensors (h + q + k + v + o for attention, h + 2 f for the
    MLP: the norm output and the gate and up projections).

    tp_style="dtensor" (recompute="none" only) models torch's
    parallelize_module, which saves the all-gathered linear inputs (h instead
    of h / tp) and a contiguous copy of the attention output."""
    a = prec["act"]
    h = m["h"]
    qkvo = m["q_dim"] + m["k_dim"] + m["v_dim"] + m["o_dim"] + m["attn_act_extra"]
    lse = 4 * m["n_heads"] / tp
    sel = recompute == "selective"
    attn = (h if sel else 2 * h) + qkvo
    if sel and m.get("mla_recompute"):
        # DeepSeek-V3 Section 3.2.3: MLA up-projections are recomputed, so q, k
        # and v are rebuilt from the saved latents (attn_act_extra).
        attn = h + m["o_dim"] + m["attn_act_extra"]
    xin = 0.5 if (sel and prec.get("fp8_expert_inputs")) else 1.0  # FP8-cached expert inputs
    fm = 2 if sel else 4  # SwiGLU intermediates kept per f
    if not moe_layer:
        mlp = (h if sel else 2 * h) + fm * m["ffn"]
        b = a * (attn + mlp) / tp + lse
    else:
        moe = m["moe"]
        mlp = (h if sel else 2 * h) + moe["n_shared"] * fm * moe["ffn_e"] + moe["top_k"] * (xin * h + fm * moe["ffn_e"])
        b = a * (attn + mlp) / tp + lse + 4 * moe["n_routed"] / tp
    if tp_style == "dtensor" and tp > 1 and not sel:
        b += a * (2 * (h - h / tp) + m["o_dim"] / tp)
    return b


# --------------------------------------------------------------------------
# Links


def axis_stride(c, axis):
    tp, cp, pp, dp = c["tp"], c["cp"], c["pp"], c["dp"]
    if axis == "tp":
        return 1
    if axis == "cp":
        return tp
    if axis == "ep":
        return tp
    if axis == "edp":  # Megatron's expert order tp-ep-dp-pp
        return tp * c["ep"] * (pp if c["order"] == "pp-dp" else 1)
    if c["order"] == "dp-pp":
        return tp * cp if axis == "dp" else tp * cp * dp
    return tp * cp if axis == "pp" else tp * cp * pp


def link(c, g, axis, size):
    """'nvlink' when the whole group fits in one node, else 'network'."""
    if size <= 1:
        return "none"
    return "nvlink" if axis_stride(c, axis) * size <= g["gpus_per_node"] else "network"


def bw_alpha(g, lk):
    return (g["nvl_bw"], g["alpha_nvl"]) if lk == "nvlink" else (g["ib_bw"], g["alpha_ib"])


# --------------------------------------------------------------------------
# The plan


def plan(cfg):
    c = dict(DEFAULTS)
    c.update(cfg)
    g = GPUS[c["gpu"]] if isinstance(c["gpu"], str) else c["gpu"]
    mc = MODELS[c["model"]] if isinstance(c["model"], str) else c["model"]
    prec = PRECISIONS[c["precision"]] if isinstance(c["precision"], str) else c["precision"]
    m = derived(mc)
    tp, cp, pp, ep = c["tp"], c["cp"], c["pp"], c["ep"]
    errors = []
    if c["world"] % (tp * cp * pp):
        errors.append("world size is not a multiple of tp x cp x pp")
    dp = max(1, c["world"] // (tp * cp * pp))
    c["dp"] = dp
    mb = c["micro_batch"]
    if c["global_batch"] % (dp * mb):
        errors.append("global batch is not a multiple of dp x micro-batch")
    mmb = max(1, c["global_batch"] // (dp * mb))  # microbatches per step per pipeline
    sched = c["schedule"] if pp > 1 else "1f1b"
    v = c["v"] if sched == "interleaved" else 1
    if sched == "dualpipe" and (pp % 2 or mmb % 2):
        errors.append("DualPipe needs even pp and an even number of microbatches")
    if c["seq"] % cp:
        errors.append("sequence length is not a multiple of cp")
    if tp > m["n_heads"] or m["n_heads"] % tp:
        errors.append("attention heads are not divisible by tp")
    moe = m["moe"]
    if ep > 1 and not moe:
        errors.append("ep > 1 needs an MoE model")
    if moe and ((dp * cp) % ep or moe["n_routed"] % ep):
        errors.append("ep must divide dp x cp and the number of routed experts")
    edp = max(1, dp * cp // ep) if moe else 0
    n_dp = dp * cp
    split = layer_split(m["L"], pp, c["stage_layers"])
    starts = [sum(split[:i]) for i in range(pp)]
    a = prec["act"]
    h = m["h"]
    n_tok = mb * c["seq"] / cp  # tokens of one microbatch on one GPU
    full_rc = c["recompute"] == "full"
    zero = c["zero"]

    # ---- per-stage parameters (elements on one GPU) and activations (bytes)
    stages = []
    for i in range(pp):
        layer_ids = range(starts[i], starts[i] + split[i])
        p_dense = 0.0
        p_exp = 0.0
        act_tok = 0.0
        act_tok_max = 0.0
        flops_tok = 0.0
        for li in layer_ids:
            moe_l = is_moe_layer(m, li)
            if moe_l:
                p_dense += m["moe_shared"] / tp
                p_exp += m["moe_experts"] / (ep * tp)
                flops_tok += 6 * (m["moe_shared"] + moe["top_k"] * 3 * h * moe["ffn_e"])
            else:
                p_dense += m["dense_layer"] / tp
                flops_tok += 6 * m["dense_layer"]
            flops_tok += 6 * c["seq"] * m["n_heads"] * (m["d_qk"] + m["d_v"])
            at = act_per_token(m, moe_l, tp, prec, c["tp_style"], c["recompute"])
            at_none = act_per_token(m, moe_l, tp, prec, c["tp_style"], "none")
            act_tok += at
            act_tok_max = max(act_tok_max, at_none)
        if i == 0:
            p_dense += m["V"] * h / tp
        if i == pp - 1:
            p_dense += m["V"] * h / tp + h
            flops_tok += 6 * m["V"] * h
        stages.append(dict(layers=split[i], p_dense=p_dense, p_exp=p_exp, act_tok=act_tok,
                           act_tok_max=act_tok_max, flops_tok=flops_tok))

    # ---- in-flight microbatches per stage
    def inflight(i):
        if pp == 1:
            return 1.0
        if sched == "dualpipe":
            return float(min(pp + 1, 2 * mmb))
        base = float(min(pp - i, mmb))
        if sched == "interleaved":
            return base * (1 + (pp - 1) / (pp * v))
        return base

    def shard_bytes(P, n):
        """(weights, grads, optimizer) bytes for P parameter elements sharded
        over a data-parallel group of n under the ZeRO stage. With pp > 1,
        torch.distributed.pipelining defers FSDP's reduce-scatter and
        reshard to the last microbatch, so ZeRO-2/3 hold unsharded weights
        and gradients for the whole step (measured in measure_mesh.py)."""
        w, gr, o = prec["w"] * P, prec["g"] * P, prec["o"] * P
        n = max(1, n)
        if zero == 0:
            return w, gr, o
        if zero == 1 or pp > 1:
            return w, gr, o / n
        if zero == 2:
            return w, gr / n, o / n
        return w / n, gr / n, o / n

    mem_stages = []
    for i, s in enumerate(stages):
        if sched == "dualpipe":
            j = pp - 1 - i
            Pd = s["p_dense"] + stages[j]["p_dense"]
            Pe = s["p_exp"] + stages[j]["p_exp"]
            nd, ne = 2 * n_dp, 2 * edp
            act_layers_tok = (s["act_tok"] + stages[j]["act_tok"]) / 2
        else:
            Pd, Pe, nd, ne = s["p_dense"], s["p_exp"], n_dp, edp
            act_layers_tok = s["act_tok"]
        wd, gd, od = shard_bytes(Pd, nd)
        we, ge, oe = shard_bytes(Pe, ne) if Pe else (0.0, 0.0, 0.0)
        transient = 0.0
        if zero == 3 and pp == 1:
            # two layers' worth of unsharded weights (current unit and prefetch)
            per_layer = (Pd + Pe) / max(1, s["layers"])
            transient = 2 * per_layer * prec["w"] * (1 - 1 / max(1, nd))
        fl = inflight(i)
        if full_rc:
            stored = fl * n_tok * s["layers"] * a * h / tp + n_tok * s["act_tok_max"]
        else:
            stored = fl * n_tok * act_layers_tok
        if i == pp - 1:
            stored += n_tok * 4 * m["V"] / tp  # FP32 logits of the microbatch in the loss
        tot = wd + we + gd + ge + od + oe + transient + stored
        mem_stages.append(dict(weights=wd + we + transient, grads=gd + ge, optimizer=od + oe,
                               activations=stored, total=tot, inflight=fl, layers=s["layers"],
                               param_elems=Pd + Pe))
    worst = max(range(pp), key=lambda i: mem_stages[i]["total"])

    # ---- compute
    tokens_step = c["global_batch"] * c["seq"]
    mat_t, attn_t = flops_per_token(mc, c["seq"])
    model_flops = (mat_t + attn_t) * tokens_step
    # tokens one GPU processes per step: its replica's tokens / (tp * cp)
    tok_gpu_layers = mmb * mb * c["seq"] / (tp * cp)
    peak = g["peak"]
    eff = c["efficiency"]
    comp = []
    for s in stages:
        fl = s["flops_tok"] * tok_gpu_layers
        attn_part = c["seq"] * 6 * m["n_heads"] * (m["d_qk"] + m["d_v"]) * s["layers"] * tok_gpu_layers
        mat_part = fl - attn_part
        if full_rc:
            mat_part *= 4 / 3
            attn_part *= 4 / 3
        rate_mat = peak * eff * (2 if prec["fp8"] else 1)
        comp.append(mat_part / rate_mat + attn_part / (peak * eff))
    if sched == "dualpipe":
        comp = [comp[i] + comp[pp - 1 - i] for i in range(pp)]
        comp = [x / 2 for x in comp]
    t_comp = max(comp)
    if pp == 1:
        bubble = 0.0
    elif sched == "dualpipe":
        bubble = 2 * (pp / 2 - 1) / (3 * mmb)
    else:
        bubble = (pp - 1) / (v * mmb)
    t_bwd = t_comp * (2 / 3)

    # ---- communication per GPU per step, on the busiest stage
    def n_moe(i):
        return sum(1 for li in range(starts[i], starts[i] + split[i]) if is_moe_layer(m, li))

    s0 = max(range(pp), key=lambda i: (stages[i]["layers"], n_moe(i), -i))
    st = stages[s0]
    moe_layers = n_moe(s0)
    comm = {}

    def add(axis, kind, nbytes, n, count, exposed_frac=1.0):
        lk = link(c, g, axis, n)
        if n <= 1 or nbytes <= 0:
            return
        bw, al = bw_alpha(g, lk)
        steps = (2 * (n - 1) if kind == "ar" else (n - 1) if kind in ("ag", "rs") else 1) * count
        sent = nbytes
        e = comm.setdefault(axis, dict(bytes=0.0, time=0.0, link=lk, ops=0))
        e["bytes"] += sent
        e["time"] += sent / bw + steps * al
        e["ops"] += count

    ring = lambda n: (n - 1) / n  # noqa: E731
    if tp > 1:
        per_mb_ops = (12 if full_rc else 8) * st["layers"] + (2 if s0 == 0 else 0) + (2 if s0 == pp - 1 else 0)
        cnt = per_mb_ops * mmb
        add("tp", "ag", cnt * ring(tp) * n_tok * h * a, tp, cnt)
    if cp > 1:
        kv_shard = min(tp, m["n_kv"])
        per = (cp - 1) * n_tok * (m["k_dim"] + m["v_dim"]) / kv_shard * a
        cnt = (3 if full_rc else 2) * st["layers"] * mmb
        add("cp", "ag", cnt * per, cp, cnt)
    if pp > 1:
        per = n_tok * h * a / tp
        # an inner stage sends one activation forward and one gradient backward per
        # microbatch and chunk; with pp = 2 and one chunk each device sends one of them
        cnt = mmb if (pp == 2 and v == 1) else 2 * mmb * v
        add("pp", "p2p", cnt * per, 2, cnt)
    # data parallel
    for axis, P, n in (("dp", st["p_dense"], n_dp), ("edp", st["p_exp"], edp)):
        if sched == "dualpipe":
            P, n = 2 * P, 2 * n
        if n <= 1 or P <= 0:
            continue
        gb, wb = P * prec["gc"], P * prec["w"]
        if zero == 0:
            add(axis, "ar", 2 * ring(n) * gb, n, 1)
        elif zero == 1 or pp > 1:
            add(axis, "rs", ring(n) * gb, n, 1)
            add(axis, "ag", ring(n) * wb, n, 1)
        elif zero == 2:
            add(axis, "rs", mmb * ring(n) * gb, n, mmb)
            add(axis, "ag", mmb * ring(n) * wb, n, mmb)
        else:
            add(axis, "rs", mmb * ring(n) * gb, n, mmb)
            add(axis, "ag", 2 * mmb * ring(n) * wb, n, 2 * mmb)
    ep_ratio = None
    if ep > 1 and moe_layers:
        tok = n_tok / tp  # sequence-sharded tokens enter the dispatch
        k = moe["top_k"]
        disp_b = 1 if prec["fp8"] else a
        per_layer_bytes = tok * k * h * (disp_b + a + a + a) * ring(ep)  # fwd dispatch, fwd combine, two bwd
        if full_rc:
            per_layer_bytes += tok * k * h * (disp_b + a) * ring(ep)
        span = math.ceil(ep * axis_stride(c, "ep") / g["gpus_per_node"])
        cnt = (6 if full_rc else 4) * moe_layers * mmb
        lk = "nvlink" if span <= 1 else "network"
        e = comm.setdefault("ep", dict(bytes=0.0, time=0.0, link=lk, ops=0))
        if span <= 1:
            t_ep = per_layer_bytes * moe_layers * mmb / g["nvl_bw"]
            ib_bytes = 0.0
        else:
            # Per token and direction: copies crossing the network. With node-limited
            # routing to M nodes and one network copy per target node (DeepSeek-V3
            # Section 3.2.2), M (N - 1) / N; without it, k (N - 1) / N.
            M = moe.get("node_limit") or 0
            Nn = span
            net_copies = (min(M, Nn) if M else k) * (Nn - 1) / Nn
            frac_net = net_copies / (k * ring(ep))
            ib_bytes = per_layer_bytes * frac_net
            nvl_bytes = per_layer_bytes  # every copy lands over NVLink inside the target node
            t_ep = max(ib_bytes / g["ib_bw"], nvl_bytes / g["nvl_bw"]) * moe_layers * mmb
            ib_bytes *= moe_layers * mmb
        t_ep += cnt * (g["alpha_ib"] if span > 1 else g["alpha_nvl"])
        e["bytes"] += per_layer_bytes * moe_layers * mmb
        e["network_bytes"] = ib_bytes
        e["time"] += t_ep
        e["ops"] += cnt
        # communication time per MoE layer per microbatch against that layer's compute
        moe_fl = 6 * (m["moe_shared"] + k * 3 * h * moe["ffn_e"]) + 6 * c["seq"] * m["n_heads"] * (m["d_qk"] + m["d_v"])
        moe_fl *= mb * c["seq"] / (tp * cp)
        t_layer = moe_fl / (peak * eff * (2 if prec["fp8"] else 1))
        ep_ratio = (t_ep / (moe_layers * mmb)) / t_layer

    # ---- exposure
    exposed = {}
    for axis, e in comm.items():
        if axis in ("dp", "edp"):
            window = t_bwd if pp == 1 else t_bwd / mmb  # only the last microbatch's backward
            x = max(0.0, e["time"] - window)
        elif axis == "ep" and c["overlap_ep"]:
            x = 0.0
        else:
            x = e["time"]
        e["exposed"] = x
        exposed[axis] = x
    t_step = t_comp * (1 + bubble) + sum(exposed.values())
    mfu = model_flops / (t_step * c["world"] * peak)
    hfu = mfu * (4 / 3 if full_rc else 1.0)
    return dict(
        ok=not errors, errors=errors, dp=dp, edp=edp, microbatches=mmb, schedule=sched, v=v,
        params_total=total_params(mc), flops_per_token=mat_t + attn_t, flops_attention_share=attn_t / (mat_t + attn_t),
        memory=mem_stages[worst], memory_stage=worst, memory_stages=mem_stages, capacity=g["capacity"],
        oom=mem_stages[worst]["total"] > g["capacity"], comm=comm, comm_stage=s0,
        time=dict(compute=t_comp, bubble=t_comp * bubble, bubble_frac=bubble, exposed=sum(exposed.values()), step=t_step),
        tokens_per_s=tokens_step / t_step, mfu=mfu, hfu=hfu, ep_comm_to_compute=ep_ratio,
    )


# --------------------------------------------------------------------------
# Published configurations

PUBLISHED = {
    # Table 4 of the Llama 3 paper, 8K-context stage on 8,192 GPUs. FSDP "shards
    # optimizer states and gradients" without resharding after forward (zero=2
    # under PP). Interleaving depth v is not reported; v = 4 here.
    "llama3-405b-8k": dict(model="llama3-405b", gpu="h100", precision="bf16", world=8192, tp=8, cp=1, pp=16,
                           seq=8192, global_batch=2048, micro_batch=1, zero=2, recompute="selective",
                           schedule="interleaved", v=4, order="pp-dp", stage_layers=[7] + [8] * 14 + [7]),
    "llama3-405b-16k": dict(model="llama3-405b", gpu="h100", precision="bf16", world=16384, tp=8, cp=1, pp=16,
                            seq=8192, global_batch=2048, micro_batch=1, zero=2, recompute="selective",
                            schedule="interleaved", v=4, order="pp-dp", stage_layers=[7] + [8] * 14 + [7]),
    "llama3-405b-128k": dict(model="llama3-405b", gpu="h100", precision="bf16", world=16384, tp=8, cp=16, pp=16,
                             seq=131072, global_batch=128, micro_batch=1, zero=2, recompute="selective",
                             schedule="interleaved", v=4, order="pp-dp", stage_layers=[7] + [8] * 14 + [7]),
    # DeepSeek-V3 Section 3.2 and 4.2: 2048 H800s, PP16 (DualPipe), EP64 over 8
    # nodes, ZeRO-1, no TP, sequence 4096, final batch 15360. Micro-batch size is
    # not reported; 1 here.
    "deepseek-v3": dict(model="deepseek-v3", gpu="h800", precision="fp8-dsv3", world=2048, tp=1, cp=1, pp=16, ep=64,
                        seq=4096, global_batch=15360, micro_batch=1, zero=1, recompute="selective",
                        schedule="dualpipe", order="dp-pp", overlap_ep=True),
}


def implied_efficiency(cfg, target_mfu, lo=0.05, hi=1.0):
    """The achievable fraction of peak at which the model reproduces a
    reported MFU (bisection; MFU rises monotonically with efficiency)."""
    for _ in range(60):
        mid = (lo + hi) / 2
        if plan(dict(cfg, efficiency=mid))["mfu"] < target_mfu:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def _fmt(x):
    return f"{x / 1e9:.1f} GB"


if __name__ == "__main__":
    import json
    import sys

    names = sys.argv[1:] or list(PUBLISHED)
    for n in names:
        r = plan(PUBLISHED[n])
        mem = r["memory"]
        print(n, "ok" if r["ok"] else r["errors"])
        print("  params", f'{r["params_total"] / 1e9:.1f}B', "dp", r["dp"], "edp", r["edp"], "microbatches", r["microbatches"])
        print("  memory stage", r["memory_stage"], {k: _fmt(v) for k, v in mem.items() if k in ("weights", "grads", "optimizer", "activations", "total")},
              "inflight", mem["inflight"])
        for ax, e in r["comm"].items():
            print(f'  {ax:4s} {e["link"]:8s} {e["bytes"] / 1e9:9.2f} GB  {e["time"] * 1e3:9.1f} ms  exposed {e["exposed"] * 1e3:8.1f} ms')
        t = r["time"]
        print(f'  compute {t["compute"]:.2f} s bubble {t["bubble"]:.2f} s ({t["bubble_frac"]:.3f}) exposed {t["exposed"]:.2f} s step {t["step"]:.2f} s')
        print(f'  MFU {r["mfu"]:.3f} HFU {r["hfu"]:.3f} tokens/s {r["tokens_per_s"]:.3e} ep ratio {r["ep_comm_to_compute"]}')
