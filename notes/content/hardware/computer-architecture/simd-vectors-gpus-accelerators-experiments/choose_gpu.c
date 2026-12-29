// The body of the loop as one GPU thread runs it. Compiled, not run:
//   clang --target=nvptx64-nvidia-cuda -march=sm_90 -O3 -S -o results/choose_gpu.ptx choose_gpu.c
void choose_thread(int *restrict c, const int *restrict a,
                   const int *restrict b, int t, int i) {
  if (a[i] < t) c[i] = a[i] + b[i];
  else          c[i] = a[i] - b[i];
}
