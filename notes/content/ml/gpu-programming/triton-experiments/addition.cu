#include <cuda_runtime.h>
#include <stdio.h>
#include <stdlib.h>

#define BLOCK_SIZE 256

__global__ void addition(
    const float *a, const float *b,
    float *c, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n)
        c[i] = a[i] + b[i];
}

void check(cudaError_t error) {
    if (error == cudaSuccess) return;
    fprintf(stderr, "%s\n", cudaGetErrorString(error));
    exit(1);
}

int main() {
    int n = 100000000;
    // As an int, this product overflows from n = 2^29 on.
    size_t size = (size_t)n * sizeof(float);

    float *a = (float *)malloc(size);
    float *b = (float *)malloc(size);
    float *c = (float *)malloc(size);
    for (int i = 0; i < n; i++) {
        a[i] = i;
        b[i] = i;
    }

    float *d_a, *d_b, *d_c;
    check(cudaMalloc(&d_a, size));
    check(cudaMalloc(&d_b, size));
    check(cudaMalloc(&d_c, size));
    check(cudaMemcpy(d_a, a, size, cudaMemcpyHostToDevice));
    check(cudaMemcpy(d_b, b, size, cudaMemcpyHostToDevice));

    dim3 grid((n + BLOCK_SIZE - 1) / BLOCK_SIZE);
    dim3 block(BLOCK_SIZE);
    addition<<<grid, block>>>(d_a, d_b, d_c, n);
    // Reports a failed launch, such as a bad grid.
    check(cudaGetLastError());
    // Reports errors while running, such as a bad address.
    check(cudaDeviceSynchronize());

    check(cudaMemcpy(c, d_c, size, cudaMemcpyDeviceToHost));
    for (int i = 0; i < n; i++) {
        if (c[i] != a[i] + b[i]) {
            printf("Error at %d\n", i);
            break;
        }
    }

    cudaFree(d_a); cudaFree(d_b); cudaFree(d_c);
    free(a); free(b); free(c);
    return 0;
}
