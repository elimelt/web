---
title: PEFT and Preference Optimization
aliases:
  - llm-serving-systems/peft-and-preference-optimization
  - ml/serving-systems/peft-and-preference-optimization
category: Machine Learning Systems
tags:
  - peft
  - lora
  - qlora
  - rlhf
  - dpo
  - fine-tuning
  - memory-efficiency
  - machine-learning
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Model adaptation from SFT through RLHF to DPO, with a worked memory comparison of full fine-tuning, LoRA and QLoRA, and multi-adapter serving.
sources:
  - title: "LoRA: Low-Rank Adaptation of Large Language Models"
    url: https://arxiv.org/abs/2106.09685
    type: paper
  - title: "QLoRA: Efficient Finetuning of Quantized LLMs"
    url: https://arxiv.org/abs/2305.14314
    type: paper
  - title: "Training language models to follow instructions with human feedback"
    url: https://arxiv.org/abs/2203.02155
    type: paper
  - title: "Direct Preference Optimization: Your Language Model is Secretly a Reward Model"
    url: https://arxiv.org/abs/2305.18290
    type: paper
  - title: "S-LoRA: Serving Thousands of Concurrent LoRA Adapters"
    url: https://arxiv.org/abs/2311.03285
    type: paper
  - title: "A General Theoretical Paradigm to Understand Learning from Human Preferences"
    url: https://arxiv.org/abs/2310.12036
    type: paper
  - title: "Transformers documentation: bitsandbytes"
    url: https://huggingface.co/docs/transformers/quantization/bitsandbytes
    type: docs
---

Adaptation of a pretrained base model into a preference-tuned chat model consists of supervised fine-tuning (SFT) on demonstrations followed by preference optimization, either RLHF's PPO loop or DPO. Parameter-efficient fine-tuning (PEFT) methods such as LoRA and QLoRA carry out any of these stages while training only a small set of added parameters.

The memory cost of each stage follows from the mixed-precision accounting for full fine-tuning under Adam given in [[ml/training-systems/parallelism|Parallelism]]. Applied to LoRA, the same accounting shows that LoRA reduces the trainable-state term (gradients and optimizer state) and leaves the weight term unchanged. QLoRA additionally reduces the weight term by quantizing the frozen base.

## From pretraining to preference: the adaptation pipeline

The pipeline used for InstructGPT, which follows earlier RLHF work on summarization and text continuation, runs three stages on top of a pretrained base model. SFT trains on instruction-response demonstrations with ordinary cross-entropy, which trains the model on a response format and a range of tasks. RLHF then trains a reward model on human preference comparisons and uses it to fine-tune the SFT policy with PPO. DPO replaces the reward-model-plus-PPO stage with a single supervised loss computed directly on preference pairs. LoRA and QLoRA are methods for running SFT, RLHF or DPO training without updating the full parameter set, and they do not form a separate stage.

## LoRA: low-rank adapters

[LoRA](https://arxiv.org/abs/2106.09685) freezes the pretrained weight matrix $W_0 \in \mathbb{R}^{d \times k}$ and adds a low-rank update $\Delta W = BA$, with $B \in \mathbb{R}^{d \times r}$, $A \in \mathbb{R}^{r \times k}$, and rank $r \ll \min(d,k)$. The forward pass becomes $h = W_0 x + \frac{\alpha}{r} BAx$, where the constant $\alpha$ scales the update so that changing $r$ requires less retuning of other hyperparameters. $A$ is initialized from a Gaussian and $B$ to zero, so $\Delta W = 0$ and the adapted model equals the base model at the start of training. Only $A$ and $B$ receive gradients; $W_0$ never does. At inference $\frac{\alpha}{r}BA$ can be added into $W_0$, after which the model has the original shape and no added latency.

Trainable parameters per adapted matrix are $r(d+k)$ instead of $dk$. For a square $d \times d$ matrix the reduction factor is $\frac{d}{2r}$: at $d = 4096$ and $r = 16$, that is a 128x reduction in parameters for that matrix. The saving applies to gradients and optimizer state as well as to parameter storage, since both are needed only for the $r(d+k)$ trainable values.

## QLoRA: quantized frozen base

[QLoRA](https://arxiv.org/abs/2305.14314) further reduces memory by storing the frozen base in 4-bit NF4 (a data type built for normally distributed weights) instead of FP16, while keeping the LoRA adapters themselves in BF16. With it the authors fine-tuned a 65B-parameter model on a single 48 GB GPU. Two additional mechanisms reduce memory further.

- **Double quantization.** Block quantization needs one scale constant per block. At block size 64, an FP32 constant adds $32/64 = 0.5$ bits per parameter. QLoRA quantizes the constants themselves (FP32 to FP8, block size 256), reducing that overhead to $8/64 + 32/(64 \times 256) = 0.127$ bits per parameter, a saving of 0.373 bits per parameter, or about 3 GB for a 65B-parameter model.
- **Paged optimizers.** Optimizer state for the small trainable adapter set is allocated in NVIDIA unified memory, which pages between CPU and GPU automatically when a memory spike would otherwise trigger an out-of-memory error, at the cost of a stall when a page fault occurs.

Backpropagation flows through the frozen 4-bit weights (dequantized to BF16 on the fly for each matmul) into the BF16 adapters; the base weights themselves are never updated and never need gradients or optimizer state.

## Worked example: full fine-tuning vs LoRA vs QLoRA on Llama-3-8B

Consider Llama-3-8B ($P = 8.03 \times 10^9$ parameters, hidden size 4096, 32 layers), the model used in [[ml/serving-systems/memory-management|Memory Management]]'s KV-cache example, with LoRA at rank $r = 16$ on the four attention projections of each layer. The query and output projections are $4096 \times 4096$. Llama-3-8B uses grouped-query attention with 8 KV heads of dimension 128, so the key and value projections are $4096 \times 1024$:

$$\text{Trainable params} = 32 \times 16 \times \big[2(4096 + 4096) + 2(4096 + 1024)\big] = 13.6\text{M}$$

This is 0.17% of $P$. Under the ZeRO-style mixed-precision accounting from [[ml/training-systems/parallelism|Parallelism]], each trainable parameter costs 16 bytes: 2 for FP16 weights, 2 for FP16 gradients, and 12 for the FP32 master weights, momentum and variance. A frozen FP16 parameter costs 2 bytes. Full fine-tuning therefore holds $2P$ of weights and $14P$ of gradients and optimizer state, and LoRA holds $2P$ of frozen weights and $16 \times 13.6\text{M}$ bytes of adapter state.

| Method  | Weights | Trainable state | Total    |
| ------- | ------- | --------------- | -------- |
| Full FT | 16.1 GB | 112 GB          | ~128 GB  |
| LoRA    | 16.1 GB | 0.22 GB         | ~16.3 GB |
| QLoRA   | 5.7 GB  | 0.22 GB         | ~5.9 GB  |

Full fine-tuning exceeds an 80 GB H100 before activations are counted. LoRA reduces the trainable state to that of 13.6M parameters, so the frozen 16 GB base dominates the budget. QLoRA then shrinks the base. At 4.127 bits per parameter all of $P$ would take 4.1 GB, but the [bitsandbytes integration in Transformers](https://huggingface.co/docs/transformers/quantization/bitsandbytes) quantizes only `nn.Linear` layers and leaves the output head in 16-bit. In Llama-3-8B the 6.98B parameters in the transformer blocks' linear layers take 3.6 GB in NF4, while the token embedding and output head ($128{,}256 \times 4096$ each, untied) hold 1.05B parameters and take 2.1 GB in FP16. The base reduction is therefore 2.8x for this model; it approaches 4x for models whose vocabulary is a smaller fraction of their parameters.

QLoRA found that matching full fine-tuning quality required adapters on every linear layer in the transformer blocks, not only the attention projections. Adding the three MLP projections ($4096 \times 14336$) raises the count to 41.9M trainable parameters (0.52% of $P$) and their state to 0.67 GB, which leaves the totals above nearly unchanged.

Activations, which grow with batch size and sequence length, are omitted. With adapters this small they can exceed the trainable state: for LLaMA-7B at batch size 1, QLoRA reports 567 MB of LoRA input gradients against 26 MB of LoRA parameters. Gradient checkpointing (see [[ml/training-systems/parallelism|Parallelism]]) reduces this term.

## Multi-adapter serving

Serving many fine-tuned variants of the same base model poses a different memory problem. $N$ full fine-tunes require $N$ times the weight memory, while $N$ LoRA adapters require one frozen base plus $N$ small adapter sets. Merging an adapter into $W_0$ would fix the model to one variant, so a server that mixes adapters in one batch keeps them separate and computes $W_0 x$ for the whole batch plus a per-request $BAx$ for the adapter each request targets.

[S-LoRA](https://arxiv.org/abs/2311.03285) stores all adapters in host memory and copies the ones used by running requests to the GPU. Its Unified Paging extends the [[ml/serving-systems/memory-management|PagedAttention]] page-table idea to adapter weights: a single memory pool holds both KV-cache pages and adapter-weight pages of varying LoRA rank, so a batch can mix adapters without pre-reserving worst-case space per adapter. Custom CUDA kernels batch the per-request adapter computations, and a tensor-parallel strategy extends the design across GPUs. The authors report serving thousands of adapters on one GPU or several, with throughput up to 4x that of HuggingFace PEFT and vLLM's naive LoRA support.

## RLHF: reward model plus PPO

[InstructGPT](https://arxiv.org/abs/2203.02155) trains a reward model on human rankings of model outputs, then fine-tunes the SFT policy with PPO to maximize that reward, subject to a per-token KL penalty against the frozen SFT policy that limits drift toward degenerate text exploiting the reward model (reward hacking). Running this loop requires four models resident at once: the trainable policy (actor), a value (critic) model estimating expected reward, the frozen reward model scoring generated completions, and the frozen reference policy for the KL term. Only the actor (and usually the critic) carry gradients and optimizer state; the reward model and reference are forward-only. The system must also interleave sampling (generating completions from the current policy) with training, a scheduling problem distinct from the batching concerns in [[ml/serving-systems/batching|Batching]].

## DPO: eliminating the reward model and the RL loop

[DPO](https://arxiv.org/abs/2305.18290) starts from the same KL-constrained reward-maximization objective RLHF optimizes. That objective has a closed-form optimal policy, which can be rearranged to express the reward as $\beta \log \frac{\pi(y|x)}{\pi_{ref}(y|x)}$ plus a term that depends only on the prompt $x$. Substituted into the Bradley-Terry preference model, the prompt-only term cancels, leaving a loss on log-probability ratios between the trainable policy $\pi_\theta$ and a frozen reference $\pi_{ref}$, for a preferred completion $y_w$ and dispreferred completion $y_l$:

$$\mathcal{L}_{DPO}(\pi_\theta;\pi_{ref}) = -\mathbb{E}_{(x,y_w,y_l)}\Big[\log \sigma\big(\hat r_\theta(x,y_w) - \hat r_\theta(x,y_l)\big)\Big]$$

$$\hat r_\theta(x,y) = \beta \log\frac{\pi_\theta(y|x)}{\pi_{ref}(y|x)}$$

The implicit reward $\hat r_\theta$ is the reward under which $\pi_\theta$ would be the optimal policy. $\beta$ controls the strength of the KL constraint, playing the same role the KL penalty coefficient plays in PPO. DPO trains on static preference data with no sampling loop. The policy needs forward and backward passes; the reference needs only forward passes over the fixed dataset, so its log-probabilities can be computed once before training and the reference need not stay resident. No reward model or value function is trained, which removes their memory and the scheduling of a sampling phase relative to RLHF.

## LoRA and QLoRA with DPO: the frozen base as the reference

DPO sets $\pi_{ref}$ to the SFT model. When the DPO adapter is attached to that SFT model (with any SFT adapter already merged into it), the frozen reference is the same frozen base that the adapter modifies, and because $B$ starts at zero the policy starts equal to the reference. Instead of two full copies of the weights, a LoRA-DPO setup holds one frozen base and one trainable adapter. The reference log-probabilities come from a forward pass with the adapter disabled, and the policy log-probabilities come from a forward pass with it enabled. This halves the weight-memory cost of the two-model DPO setup relative to full-parameter DPO, in addition to the trainable-state savings LoRA already provides for SFT.

## Edge cases or limits

LoRA's low-rank assumption can limit quality. Harder tasks or larger distribution shifts from the base model sometimes require larger $r$ or more adapted matrices to match full fine-tuning quality, which reduces the memory advantage. QLoRA's 4-bit base adds a dequantization cost to every forward and backward pass, so it reduces memory at the cost of compute and offers little benefit when GPU memory is not the limiting resource.

DPO's reference should be the model that generated the preference pairs, normally the SFT model. When that model is unavailable, the DPO authors first fine-tune on the preferred completions, which reduces the distribution shift between the data and $\pi_{ref}$. DPO's KL constraint is also implicit: it acts only through the log-ratios on the training pairs. [Azar et al.](https://arxiv.org/abs/2310.12036) show that when preferences are deterministic or nearly so, the loss keeps decreasing as the margin between $y_w$ and $y_l$ grows without bound, so the policy overfits the preference data whatever the value of $\beta$.

## Related notes

- [[ml/serving-systems/memory-management|Memory Management]]
- [[ml/training-systems/parallelism|Parallelism]]
- [[ml/serving-systems/quantization|Quantization]]
- [[ml/serving-systems/batching|Batching]]
