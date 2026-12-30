"""How many tokens' K,V one saved state of Qwen3.5-9B weighs, from its config.

Shapes: Gated DeltaNet in transformers' modeling_qwen3_5.py. Precision: 32-bit
recurrent state, 16-bit convolution inputs and K,V, as in FrontierReplay
(arXiv 2611.26020), whose Table 1 measures 49.1 MiB.
"""
c = dict(  # huggingface.co/Qwen/Qwen3.5-9B/blob/main/config.json, text_config
    full_attention=8, linear_attention=24, num_key_value_heads=4, head_dim=256, hidden_size=4096,
    linear_num_value_heads=32, linear_num_key_heads=16, linear_key_head_dim=128, linear_value_head_dim=128, linear_conv_kernel_dim=4)
kv = c["full_attention"] * 2 * c["num_key_value_heads"] * c["head_dim"] * 2  # bytes per token
recurrent = c["linear_num_value_heads"] * c["linear_key_head_dim"] * c["linear_value_head_dim"] * 4
inputs = 2 * c["linear_num_key_heads"] * c["linear_key_head_dim"] + c["linear_num_value_heads"] * c["linear_value_head_dim"]
conv = (c["linear_conv_kernel_dim"] - 1) * inputs * 2
state = c["linear_attention"] * (recurrent + conv)
print(f"K,V: {kv / 1024:.0f} KiB per token")
print(f"state: {state / 2**20:.1f} MiB, as much as the K,V of {state / kv:.0f} tokens")
# vLLM's hybrid_kv_cache_manager.md, case 4: a block is made long enough that one attention
# layer's K,V for it takes at least as much room as one recurrent layer's state.
per_layer = kv / c["full_attention"]
need = (recurrent + conv) / per_layer
print(f"block: at least {need:.0f} tokens, {-(-need // 16) * 16:.0f} in whole sixteens")
assert abs(state / 2**20 - 49.1) < 0.05  # FrontierReplay, Table 1
