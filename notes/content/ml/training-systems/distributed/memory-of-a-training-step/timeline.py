"""Records live tensor memory by category over one training step of a small
Llama-style model (autocast BF16, FP32 parameters, Adam), for each
checkpointing mode and two batch shapes. Writes timeline-raw.json (every
event's total, exact bytes) and timeline-figure.json (the downsampled replay
the figure loads), and returns the summary numbers for results.json.

    python3 timeline.py            # from this folder; byte counts, no timing
"""
import json
import sys
import time

import torch

import ckpt
import memtrack
import model as M

CFG = dict(V=8192, h=512, a=8, g=2, f=1792, L=4)
SHAPES = {"short": (1, 256), "long": (4, 1024)}
MODES = ["none", "selective", "full"]
POINTS = 140
KIB = 1024


def analytic_act(mode, b, s, c=CFG):
    """Bytes of forward-created tensors alive at the end of the forward pass."""
    h, a, g, f, L, V = c["h"], c["a"], c["g"], c["f"], c["L"], c["V"]
    sbh, sb = s * b * h, s * b
    if mode == "none":
        # fp32 norm inputs 2x4sbh, three BF16 casts of norm1's output (6sbh),
        # two of norm2's (4sbh), q 2sbh, k and v 2sbh*g/a each, O 2sbh,
        # SwiGLU 4 x 2sbf, logsumexp 4asb (FP32), two rstd 4sb.
        per = sbh * (22 + 4 * g / a) + 8 * sb * f + 4 * a * sb + 8 * sb
    elif mode == "selective":
        # block input (FP32), q, k, v, O, logsumexp, outputs of o, gate, up, down
        per = sbh * (12 + 4 * g / a) + 4 * sb * f + 4 * a * sb
    else:
        per = 4 * sbh
    d = h // a
    model_terms = (8 * sb * 2          # token ids and targets (int64)
                   + 2 * 2 * s * d     # RoPE cos and sin tables (BF16)
                   + 4 * sbh + 4 * sb  # final RMSNorm input (FP32) and rstd
                   + 2 * sbh           # BF16 cast of the output layer's input
                   + 4 * sb * V        # log_softmax output (FP32)
                   + 2 * 4)            # loss and nll_loss's total_weight (FP32 scalars)
    return int(L * per + model_terms)


def run(shape, mode, optim_kind="loop", seed=0):
    torch.manual_seed(seed)
    b, s = SHAPES[shape]
    m = M.LlamaModel(norm="fused", gqa="sdpa", **CFG)
    m.block_fn = ckpt.block_fn(mode)
    kw = {"loop": dict(foreach=False), "foreach": dict(foreach=True), "fused": dict(fused=True)}[optim_kind]
    opt = torch.optim.Adam(m.parameters(), lr=1e-3, **kw)
    gen = torch.Generator().manual_seed(seed)

    def batch():
        x = torch.randint(0, CFG["V"], (b, s + 1), generator=gen)
        return x[:, :-1].clone(), x[:, 1:].clone()

    def step(ids, tgt, tl=None):
        if tl: tl.phase = "zero_grad"
        opt.zero_grad(set_to_none=True)
        if tl: tl.phase = "forward"
        with torch.autocast("cpu", torch.bfloat16):
            loss = m(ids, tgt, torch.bfloat16)
        if tl:
            tl.end_forward = len(tl.samples) - 1
            tl.phase = "backward"
            tl.layer = -1  # set again when the gradient of a block's output arrives
        loss.backward()
        if tl: tl.phase = "optimizer"
        opt.step()
        if tl: tl._sample("(end)")
        return loss.item()

    step(*batch())  # warm-up: creates Adam's state and the gradients
    ids, tgt = batch()
    tl = memtrack.Timeline(m, opt)
    tl._add(ids.untyped_storage(), "act")
    tl._add(tgt.untyped_storage(), "act")
    hs = tl.install(m.blocks)
    t0 = time.perf_counter()
    with tl:
        loss = step(ids, tgt, tl)
    wall = time.perf_counter() - t0
    for hnd in hs:
        hnd.remove()
    return tl, dict(loss=loss, wall_s=wall, b=b, s=s,
                    n_params=sum(p.numel() for p in m.parameters()),
                    n_matmul_params=sum(p.numel() for n, p in m.named_parameters() if p.dim() == 2 and "embed" not in n))


def summarize(tl, info, mode):
    S = tl.samples
    totals = [x[6] for x in S]
    ipk = max(range(len(S)), key=totals.__getitem__)
    ef = tl.end_forward
    first_bw = ef + 1
    cats_at = lambda i: {k: S[i][5][k] for k in memtrack.CATS}
    phase_peak = {}
    for ph in memtrack.PHASES:
        idx = [i for i, x in enumerate(S) if x[0] == ph]
        if idx:
            j = max(idx, key=totals.__getitem__)
            phase_peak[ph] = dict(index=j, total=totals[j])
    out = dict(info)
    out.update(
        events=len(S), peak=totals[ipk], peak_index=ipk, peak_phase=S[ipk][0],
        peak_where=f"{S[ipk][0]} layer {S[ipk][1]} {S[ipk][3]} {S[ipk][4]}",
        peak_cats=cats_at(ipk), end_forward_index=ef, end_forward_cats=cats_at(ef),
        end_forward_total=totals[ef],
        act_end_forward=S[ef][5]["act"], act_analytic=analytic_act(mode, info["b"], info["s"]),
        phase_peak=phase_peak, start_total=totals[0], end_total=totals[-1],
    )
    return out


def downsample(S, n):
    """Keeps, for each of n buckets of consecutive events, the event with the
    largest total, so the replay's envelope is exact at the kept events and
    contains the step's peak."""
    N = len(S)
    keep = set([0, N - 1])
    for k in range(n):
        lo, hi = k * N // n, max(k * N // n + 1, (k + 1) * N // n)
        keep.add(max(range(lo, min(hi, N)), key=lambda i: S[i][6]))
    return sorted(keep)


def main():
    results, raw, fig = {}, {}, {"categories": memtrack.CATS, "phases": memtrack.PHASES, "runs": {}}
    texts, text_ix = [], {}

    def tix(t):
        if t not in text_ix:
            text_ix[t] = len(texts)
            texts.append(t)
        return text_ix[t]

    for shape in SHAPES:
        for mode in MODES:
            tl, info = run(shape, mode)
            S = tl.samples
            name = f"{shape}/{mode}"
            res = summarize(tl, info, mode)
            results[name] = res
            raw[name] = dict(phase=[memtrack.PHASES.index(x[0]) for x in S], total=[x[6] for x in S],
                             end_forward=tl.end_forward)
            keep = sorted(set(downsample(S, POINTS)) | {tl.end_forward, res["peak_index"]})
            # Each kept event: index, phase, layer, recomputing, label, aten op,
            # the seven categories in KiB (rounded), and the exact total in bytes.
            pts = []
            for i in keep:
                ph, layer, rec, label, op, tot, total = S[i]
                pts.append([i, memtrack.PHASES.index(ph), layer, int(rec), tix(label), tix(op)]
                           + [round(tot[c] / KIB) for c in memtrack.CATS] + [total])
            fig["runs"][name] = dict(events=len(S), peak=res["peak"], peak_index=res["peak_index"],
                                     end_forward=tl.end_forward, act_analytic=res["act_analytic"],
                                     act_end_forward=res["act_end_forward"], b=info["b"], s=info["s"], points=pts)
            print(f"{name}: {len(S)} events, peak {res['peak']/2**20:.2f} MiB in {res['peak_where']}; "
                  f"act at end of forward {res['act_end_forward']/2**20:.3f} MiB, analytic {res['act_analytic']/2**20:.3f} MiB; "
                  f"wall {info['wall_s']:.2f} s", flush=True)
    # Optimizer implementations, short sequences (where the peak is in the optimizer step)
    for kind in ["loop", "foreach", "fused"]:
        tl, info = run("short", "none", kind)
        res = summarize(tl, info, "none")
        results[f"short/none/adam-{kind}"] = dict(peak=res["peak"], peak_phase=res["peak_phase"],
                                                  optimizer_peak=res["phase_peak"]["optimizer"]["total"],
                                                  before_optimizer=tl.samples[[x[0] for x in tl.samples].index("optimizer") - 1][6],
                                                  end_total=res["end_total"])
        print(f"adam {kind}: optimizer-phase peak {res['phase_peak']['optimizer']['total']/2**20:.2f} MiB, "
              f"before step {results[f'short/none/adam-{kind}']['before_optimizer']/2**20:.2f} MiB", flush=True)
    fig["texts"] = texts
    fig["config"] = CFG
    fig["kib"] = KIB
    return results, raw, fig


if __name__ == "__main__":
    results, raw, fig = main()
    json.dump(results, open("timeline-results.json", "w"), indent=1)
    json.dump(raw, open("timeline-raw.json", "w"), separators=(",", ":"))
    json.dump(fig, open("timeline-figure.json", "w"), separators=(",", ":"))
