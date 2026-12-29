// The kernels whose instructions compiled_counts.py counts. Compiled for the
// H100 (sm_90), never run: there was no GPU.
//
// reduce1 to reduce3 are the shared-memory loops of Harris's "Optimizing
// Parallel Reduction in CUDA" (slides, SC07), one thread block each reducing
// blockDim.x integers. In the _fixed versions the block size is a constant.
#include <cuda_bf16.h>

#ifndef TILE
#define TILE 32
#endif
#ifndef PAD
#define PAD 0
#endif

// ---- Transposes, as in how-to-write-a-fast-kernel.

extern "C" __global__ void transpose_rows(const float *in, float *out, int rows, int cols) {
    int col = blockIdx.x * blockDim.x + threadIdx.x;
    int row = blockIdx.y * blockDim.y + threadIdx.y;
    if (row < rows && col < cols) out[col * rows + row] = in[row * cols + col];
}

extern "C" __global__ void transpose_tiled(const float *in, float *out, int rows, int cols) {
    __shared__ float tile[TILE][TILE + PAD];
    int x = blockIdx.x * TILE + threadIdx.x, y = blockIdx.y * TILE + threadIdx.y;
    for (int j = 0; j < TILE; j += blockDim.y)
        if (x < cols && y + j < rows) tile[threadIdx.y + j][threadIdx.x] = in[(y + j) * cols + x];
    __syncthreads();
    x = blockIdx.y * TILE + threadIdx.x, y = blockIdx.x * TILE + threadIdx.y;
    for (int j = 0; j < TILE; j += blockDim.y)
        if (x < rows && y + j < cols) out[(y + j) * rows + x] = tile[threadIdx.x][threadIdx.y + j];
}

// ---- Harris's reductions: his three loops, over n = the block size.

static __device__ void loop1(int *sdata,
                             unsigned tid, unsigned n) {
    // Kernel 1: a thread works if its number divides by 2s.
    for (unsigned int s = 1; s < n; s *= 2) {
        if (tid % (2 * s) == 0)
            sdata[tid] += sdata[tid + s];
        __syncthreads();
    }
}

static __device__ void loop2(int *sdata,
                             unsigned tid, unsigned n) {
    // Kernel 2: the first threads work, each on its own index.
    for (unsigned int s = 1; s < n; s *= 2) {
        int index = 2 * s * tid;
        if (index < n)
            sdata[index] += sdata[index + s];
        __syncthreads();
    }
}

static __device__ void loop3(int *sdata,
                             unsigned tid, unsigned n) {
    // Kernel 3: the first threads work, on neighbouring words.
    for (unsigned int s = n / 2; s > 0; s >>= 1) {
        if (tid < s)
            sdata[tid] += sdata[tid + s];
        __syncthreads();
    }
}

#define REDUCE(K)                                                            \
    /* sized at launch, as in his code */                                    \
    extern "C" __global__ void reduce##K(const int *in, int *out) {          \
        extern __shared__ int sdata[];                                       \
        unsigned int tid = threadIdx.x;                                      \
        sdata[tid] = in[blockIdx.x * blockDim.x + tid];                      \
        __syncthreads();                                                     \
        loop##K(sdata, tid, blockDim.x);                                     \
        if (tid == 0) out[blockIdx.x] = sdata[0];                            \
    }                                                                        \
    /* sized when compiled */                                                \
    extern "C" __global__ void reduce##K##_fixed(const int *in, int *out) {  \
        __shared__ int sdata[128];                                           \
        unsigned int tid = threadIdx.x;                                      \
        sdata[tid] = in[blockIdx.x * 128 + tid];                             \
        __syncthreads();                                                     \
        loop##K(sdata, tid, 128);                                            \
        if (tid == 0) out[blockIdx.x] = sdata[0];                            \
    }
REDUCE(1)
REDUCE(2)
REDUCE(3)

// Harris's last step on top of kernel 1: every thread first adds 32 numbers.
extern "C" __global__ void reduce1_sum32(const int *in, int *out) {
    extern __shared__ int sdata[];
    unsigned int tid = threadIdx.x;
    const int *p = in + blockIdx.x * blockDim.x * 32 + tid;
    int sum = 0;
    for (int j = 0; j < 32; j++) sum += p[j * blockDim.x];
    sdata[tid] = sum;
    __syncthreads();
    loop1(sdata, tid, blockDim.x);
    if (tid == 0) out[blockIdx.x] = sdata[0];
}

// ---- Residual add and RMSNorm of one 4,096-wide BF16 row per block of 256
// threads, as two kernels and as one.

#define D 4096
#define T 256
typedef __nv_bfloat16 bf16;

static __device__ float sum_of_squares(float mine) {
    __shared__ float s[T];
    s[threadIdx.x] = mine;
    __syncthreads();
#pragma unroll
    for (int k = T / 2; k > 0; k >>= 1) {
        if (threadIdx.x < k) s[threadIdx.x] += s[threadIdx.x + k];
        __syncthreads();
    }
    return s[0];
}

extern "C" __global__ void residual(const bf16 *a, const bf16 *b, bf16 *h) {
    int at = blockIdx.x * D + threadIdx.x;
#pragma unroll
    for (int j = 0; j < D; j += T) h[at + j] = a[at + j] + b[at + j];
}

extern "C" __global__ void rmsnorm(const bf16 *h, const bf16 *g, bf16 *out) {
    int at = blockIdx.x * D + threadIdx.x;
    float x[D / T], sq = 0;
#pragma unroll
    for (int j = 0; j < D / T; j++) {
        x[j] = __bfloat162float(h[at + j * T]);
        sq += x[j] * x[j];
    }
    float scale = rsqrtf(sum_of_squares(sq) / D + 1e-5f);
#pragma unroll
    for (int j = 0; j < D / T; j++)
        out[at + j * T] = __float2bfloat16(x[j] * scale * __bfloat162float(g[threadIdx.x + j * T]));
}

// The residual stream h is still needed by the next residual add, so it is written too.
extern "C" __global__ void residual_rmsnorm(const bf16 *a, const bf16 *b, const bf16 *g, bf16 *h, bf16 *out) {
    int at = blockIdx.x * D + threadIdx.x;
    float x[D / T], sq = 0;
#pragma unroll
    for (int j = 0; j < D / T; j++) {
        bf16 v = a[at + j * T] + b[at + j * T];
        h[at + j * T] = v;
        x[j] = __bfloat162float(v);
        sq += x[j] * x[j];
    }
    float scale = rsqrtf(sum_of_squares(sq) / D + 1e-5f);
#pragma unroll
    for (int j = 0; j < D / T; j++)
        out[at + j * T] = __float2bfloat16(x[j] * scale * __bfloat162float(g[threadIdx.x + j * T]));
}
