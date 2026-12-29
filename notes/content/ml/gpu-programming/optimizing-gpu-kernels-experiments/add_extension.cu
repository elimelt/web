#include <torch/extension.h>
#include <ATen/cuda/CUDAContext.h>
#include <c10/cuda/CUDAException.h>
#include <c10/cuda/CUDAGuard.h>

__global__ void add_kernel(const int *a, const int *b,
    int *c, int64_t num) {
    int64_t index = (int64_t)blockIdx.x * blockDim.x
        + threadIdx.x;
    if (index < num) {
        c[index] = a[index] + b[index];
    }
}

torch::Tensor add(torch::Tensor a, torch::Tensor b) {
    for (const auto &t : {a, b}) {
        TORCH_CHECK(t.is_cuda(), "not on the GPU");
        TORCH_CHECK(t.scalar_type() == torch::kInt32, "not int32");
        TORCH_CHECK(t.is_contiguous(), "not contiguous");
    }
    TORCH_CHECK(a.sizes() == b.sizes(), "shapes differ");
    TORCH_CHECK(a.device() == b.device(), "different GPUs");
    auto num = a.numel();
    auto c = torch::empty_like(a);
    if (num == 0) return c;

    // Launch on the GPU that holds the data
    c10::cuda::CUDAGuard guard(a.device());
    int threads = 256;
    int blocks = (num + threads - 1) / threads;

    // PyTorch's current stream: ordered, and nothing waits
    auto stream = at::cuda::getCurrentCUDAStream();
    add_kernel<<<blocks, threads, 0, stream>>>(
        a.data_ptr<int>(), b.data_ptr<int>(),
        c.data_ptr<int>(), num);
    C10_CUDA_KERNEL_LAUNCH_CHECK();
    return c;
}

PYBIND11_MODULE(TORCH_EXTENSION_NAME, m) {
    m.def("add", &add, "Add two int32 tensors");
}
