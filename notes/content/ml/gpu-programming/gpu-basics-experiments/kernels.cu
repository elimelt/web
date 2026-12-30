// Grid-stride loops compiled for sm_90 (H100). Every warp runs the same loop
// body many times, so the body's instruction mix sets steady-state issue.

// The vector add from the note, one float per thread per iteration.
__global__ void add(const float *__restrict__ a, const float *__restrict__ b,
                    float *__restrict__ c, int n) {
    int me = blockIdx.x * blockDim.x
        + threadIdx.x;
    for (int i = me; i < n;
        i += gridDim.x * blockDim.x)
        c[i] = a[i] + b[i];
}

// The same add with 16-byte vector loads and stores (four floats per thread).
__global__ void add_v4(const float4 *__restrict__ a, const float4 *__restrict__ b,
                       float4 *__restrict__ c, int n4) {
    for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < n4;
         i += gridDim.x * blockDim.x) {
        float4 x = a[i], y = b[i];
        c[i] = make_float4(x.x + y.x, x.y + y.y, x.z + y.z, x.w + y.w);
    }
}

// Compute-heavy: 128 dependent fused multiply-adds per loaded element
// (Horner evaluation of a degree-128 polynomial with constant coefficients p, q).
__global__ void poly(const float *__restrict__ x, float *__restrict__ y,
                     float p, float q, int n) {
    for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < n;
         i += gridDim.x * blockDim.x) {
        float v = x[i];
#pragma unroll
        for (int k = 0; k < 128; k++)
            v = fmaf(v, p, q);
        y[i] = v;
    }
}
