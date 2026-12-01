---
title: Batching in LLM Serving Systems
aliases:
  - llm-serving-systems/batching
category: Machine Learning Systems
tags:
  - batching
  - performance
  - throughput
  - latency
  - llm
  - serving-systems
  - machine-learning
  - kv-cache
date: 2025-05-25
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: Batching strategies for LLM serving (simple, continuous, chunked prefill, prefill-decode disaggregation), their effect on throughput, TTFT and TPOT, and the batch-size formulas implied by SLO and KV-cache constraints.
sources:
  - title: CSE 599K, LLM Serving Systems, University of Washington, Spring 2025 (lecture notes)
    type: lecture
  - title: "Orca: A Distributed Serving System for Transformer-Based Generative Models (OSDI 2022)"
    url: https://www.usenix.org/conference/osdi22/presentation/yu
    type: paper
  - title: "SARATHI: Efficient LLM Inference by Piggybacking Decodes with Chunked Prefills"
    url: https://arxiv.org/abs/2308.16369
    type: paper
  - title: "Taming Throughput-Latency Tradeoff in LLM Inference with Sarathi-Serve (OSDI 2024)"
    url: https://arxiv.org/abs/2403.02310
    type: paper
  - title: "DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving (OSDI 2024)"
    url: https://arxiv.org/abs/2401.09670
    type: paper
---

Batching in LLM serving executes the forward passes of several requests as one set of matrix multiplications, so that each weight read from memory is applied to many tokens. Batching strategies differ in when a request joins or leaves the batch and in whether prefill and decode share an iteration or a machine.

Batch size sets the operating point between the latency and throughput models in [[ml/serving-systems/performance-modeling|Performance Modeling]], and it is limited by the per-request KV-cache costs in [[ml/serving-systems/memory-management|Memory Management]].

The material began as notes for CSE 599K "LLM Serving Systems" at the University of Washington, Spring 2025, taught by Prof. Baris Kasikci with TA Kan Zhu. The specific latencies and capacity numbers come from lecture slides. I have not reproduced them, and the slides do not give the full measurement setup, so the numbers are illustrative.

## Core idea

An H100 requires a GEMM batch size of about 295 before it becomes compute bound (see the critical intensity derivation in [[ml/serving-systems/performance-modeling|Performance Modeling]]), so a serving system that decodes one request at a time leaves almost all of its FLOPs unused. Batching recovers that throughput at the cost of added latency, and batching strategies differ in how much latency they add and to which phase.

## User experience metrics

The latency side of the tradeoff is measured with the following quantities:

- Time to First Token (TTFT): time from request submission to the first generated token. TTFT = queuing time + prefill time.
- Time Per Output Token (TPOT, also called ITL or inter-token latency): gap between consecutive output tokens. Reported as an average or as a maximum.
- End-to-end time: queue + prefill + full decode.
- Normalized latency: end-to-end time divided by output token count.

Service level objectives combine these. An end-to-end deadline is the least restrictive target, since the system can redistribute time freely between prefill and decode. TTFT plus average TPOT is more restrictive. TTFT plus maximum TPOT is the most restrictive, because a single slow decode step violates it. When the SLO is deadline shaped, the server can deliberately delay token output to smooth generation, releasing buffered tokens at a steady rate that still meets the deadline.

## Batching strategies

### Simple batching

Simple (request-level) batching forms a batch, runs prefill for all of its requests, then decodes them in lockstep until the last request finishes. Throughput is the lowest of the four strategies because the batch completes only when its longest decode does, and the slots of finished requests remain idle until then. TPOT is short and stable, since no prefill runs while the batch decodes. A request that arrives during decoding waits for the whole batch to drain, so under load its TTFT is dominated by queuing time.

### Continuous batching (Orca)

[Orca](https://www.usenix.org/conference/osdi22/presentation/yu) schedules at iteration granularity. The batch is re-formed before every forward pass, and a slot freed by a finished request goes to a waiting request at the next iteration. Requests do not wait for the longest request in the batch, so the number of running requests stays near the maximum, throughput rises and queuing time drops. The disadvantage is interference between the phases. Prefills run inside the same iteration as decodes, so a long arriving prompt makes that iteration slow and stalls the next token of every running request.

The timelines below assume two decode slots, with R1 and R2 arriving at $t=0$ and R3 at $t=2$. Simple batching holds R1's finished slot idle and R3 in the queue until the whole batch drains, while continuous batching assigns the slot to R3 as soon as R1 finishes.

```mermaid
gantt
    dateFormat X
    axisFormat %s
    section Simple batching
    R1 decode      :done, 0, 4
    R1 slot idle   :crit, 4, 8
    R2 decode      :active, 0, 8
    R3 queued      :crit, 2, 8
    R3 decode      :8, 12
    section Continuous batching
    R1 decode      :done, 0, 4
    R2 decode      :active, 0, 8
    R3 queued      :crit, 2, 4
    R3 decode      :4, 8
```

The steady-state GEMM batch size follows from counting tokens. A request with prefill length $p$ and decode length $d$ remains in the batch for $d + 1$ iterations (one iteration processes all $p$ prompt tokens, then $d$ iterations produce one token each) and contributes $p + d$ token computations over that lifetime. With $B$ requests in flight the average tokens per iteration is

$$\text{GEMM batch size} = \frac{p+d}{d+1}B = B + \frac{p-1}{d+1}B \approx \left(1 + \frac{p}{d}\right)B \text{ for large } d$$

Longer prompts increase the GEMM batch size, and longer decodes reduce it toward $B$. In an example from lecture, $B = 512$ with $p/d = 2$ gives a GEMM batch of about $512 \times 3 = 1536$.

### Chunked prefill

Continuous batching still produces generation stalls because prefill sizes vary. Chunked prefill splits each prompt into fixed-size chunks ([SARATHI](https://arxiv.org/abs/2308.16369)) and caps the tokens per iteration at a budget. [Sarathi-Serve](https://arxiv.org/abs/2403.02310) admits all running decodes first and fills the rest of the budget with prefill chunks, choosing the budget as the largest that keeps an iteration under the TPOT target ([SLO constraints](#slo-constraints)). The GEMM batch size becomes constant, decode latency becomes bounded, and the prefill tokens use compute that a decode-only iteration would leave idle, which gives the highest throughput of the four strategies. TTFT increases, since a prompt now takes several iterations to prefill, and the scheduler must manage chunk state.

### Prefill-decode disaggregation

Prefill-decode disaggregation runs prefill and decode on separate GPUs ([DistServe](https://arxiv.org/abs/2401.09670) is the reference design). The prefill server processes the prompt and sends the KV cache to a decode server, which generates the tokens. Both TTFT and TPOT can be short because neither phase interferes with the other, and each pool can be sized and parallelized for its own latency target. Raw throughput is lower than with chunked prefill, since decode-only iterations run memory bound with the batch the KV cache allows (see [KV cache capacity](#kv-cache-capacity)) and no prefill tokens fill the idle compute. DistServe measures goodput instead, the request rate served within both the TTFT and TPOT targets, and reports up to 7.4 times more requests than colocated systems. The KV transfer adds latency. A lecture figure gives about 160 ms for a 16K-token prompt; for Llama-3-8B at 128 KiB per token that is 2 GiB, which implies a link of about 13 GB/s, roughly one 100 Gb/s NIC. Chunked prefill combined with layer-wise transfer hides most of that latency by streaming KV pages while later chunks are still computing; only the last layer of the last chunk has to move after prefill finishes.

## What limits batch size

### SLO constraints

For disaggregated serving, the prefill batch is limited by TTFT and the decode batch by TPOT. The decode constraint is $B \cdot \text{attn} + \text{GEMM}(B) + T_0 < \text{TPOT}$, where $\text{attn}$ is the per-request attention (KV read) cost, $\text{GEMM}(B)$ is the dense compute for batch size $B$, and $T_0$ is fixed per-iteration overhead.

For chunked prefill with dense token budget $B_{dense}$, the fraction $\frac{d}{p+d}$ of the budget is decode tokens, so

$$\text{Cycle time} = \text{GEMM}(B_{dense}) + \frac{d}{p+d}B_{dense} \cdot \text{attn}$$

with the constraints that cycle time stays under TPOT and $\frac{p+d}{B_{dense}} \times \text{cycle time}$ (the iterations needed to fully prefill one request, times cycle time) stays under TTFT.

### KV cache capacity

Llama-3-8B on an 80 GB H100 leaves about 64 GB after its 16 GB of weights, or 512K token slots at 128 KiB per token. [[ml/serving-systems/memory-management|Memory Management]] derives the per-token cost and reserves part of that space for activations, which leaves 458,752 slots; the lecture example below uses the round 512K. A request holds its $p$ prefill tokens for its entire decode and its decode allocation grows linearly from 0 to $d$, so on average it occupies $p + \frac{d}{2}$ token slots. With capacity $C$ tokens:

$$B = \frac{C}{p + \frac{1}{2}d}$$

When lengths vary, longer requests occupy the cache for more iterations, which weights the average toward them:

$$B = \frac{d_{avg}\,C}{(pd)_{avg} + \frac{1}{2}(d^2)_{avg}}$$

In the lecture example, inputs have 1K tokens, output length is uniform on 0 to 4K, and $C = 512K$. Then $d_{avg} = 2K$, $(pd)_{avg} = 2M$, $(d^2)_{avg} = \frac{(4K)^2}{3} \approx 5.33M$, giving $B \approx \frac{2K \times 512K}{2M + 2.67M} \approx 220$. Putting the averages $p = 1K$ and $d = 2K$ into the first formula gives 256, which overestimates the batch by 17%.

The decode length $d$ is unknown at admission time, so the cache fills gradually and can be exhausted mid-decode.

### Handling memory pressure

Mitigations fall into two families. Prediction-based control uses a small encoder model to predict output length, stops admitting prefills when the predicted KV footprint would exceed capacity, and (for disaggregated setups) parks requests in a decode pending queue. When the system still runs out, it preempts running requests. vLLM preempts the most recently admitted requests first and either swaps their KV cache to CPU memory or discards it and recomputes the prefix on readmission. At peak PCIe bandwidth and peak FLOPs, reloading Llama-3-8B's cache on an A100 is about 12.6 times faster than recomputing it, but vLLM measured the two as comparable end to end for its block sizes, because many small block copies fall well short of peak bandwidth (see the eviction analysis in [[ml/serving-systems/memory-management|Memory Management]]).

## Comparison

| Method              | Throughput | TTFT           | TPOT             | Infra complexity |
| ------------------- | ---------- | -------------- | ---------------- | ---------------- |
| Simple              | Lowest     | Long (queuing) | Short            | Low              |
| Continuous batching | High       | Short          | Long, unstable   | Low              |
| Chunked prefill     | Highest    | Longer         | Long, controlled | Medium           |
| PD disaggregation   | Low        | Short          | Short            | High             |

> [!tip] Matching strategy to SLO shape
> The table also serves as a guide to choosing a strategy by SLO. A deadline-shaped SLO tolerates chunked prefill's long TTFT, which makes its higher throughput available. TTFT plus average TPOT favors continuous batching, which keeps queuing short and lets occasional slow iterations average out. Under TTFT plus maximum TPOT, prefill interference violates the SLO, and this is the case that justifies the additional hardware of PD disaggregation.

## Edge cases and open issues

Meeting a 95th-percentile SLO target sometimes requires policies with undesirable side effects, such as dropping requests with very long inputs or outputs, indefinitely delaying requests predicted to violate their SLO, or prioritizing requests with strict SLOs over lenient ones. Fairness conflicts with maximizing SLO attainment. Every request should make progress, users should get comparable throughput shares, and a graded "badness" measure of SLO violation is more useful for scheduling than a binary attain-or-violate flag. Output length remains the central uncertainty. Long generations occupy the KV cache, create memory pressure, and cause batch size oscillations, so length prediction accuracy directly affects how close a scheduler gets to the formulas above.

## Related notes

- [[systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving|request scheduling for LLM serving]]
- [[ml/serving-systems/performance-modeling|Performance Modeling]]
- [[ml/serving-systems/memory-management|Memory Management]]
- [[ml/serving-systems/speculative-decoding|Speculative Decoding]]
