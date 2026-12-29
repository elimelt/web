// The transposes of "How to write a fast kernel". run.sh compiles this file
// for a GPU and runs the same source, access by access, on a CPU.

// transpose_slow<<<rows, 1024>>>(input, output, rows, cols)
// One block per row; each thread takes the next cols / 1024 columns.
__global__ void transpose_slow(const float* input, float* output,
                               int rows, int cols) {
  int row = blockIdx.x;
  for (int j = 0; j < cols / blockDim.x; ++j) {
    int col = threadIdx.x * (cols / blockDim.x) + j;
    output[col * rows + row] = input[row * cols + col];
  }
}

// The same launch with the columns dealt out in turn: reads in order.
__global__ void transpose_reads(const float* input, float* output,
                                int rows, int cols) {
  int row = blockIdx.x;
  for (int j = 0; j < cols / blockDim.x; ++j) {
    int col = j * blockDim.x + threadIdx.x;
    output[col * rows + row] = input[row * cols + col];
  }
}

// The course's version of that, one element per thread.
// dim3 grid((cols + 31) / 32, (rows + 7) / 8), block(32, 8);
__global__ void transpose_reads_32x8(const float* input, float* output,
                                     int rows, int cols) {
  int col = blockIdx.x * blockDim.x + threadIdx.x;
  int row = blockIdx.y * blockDim.y + threadIdx.y;
  if (row < rows && col < cols)
    output[col * rows + row] = input[row * cols + col];
}

// transpose_patch<<<rows, 1024>>>, 8192 x 8192 only.
// Each warp covers 8 rows by 4 columns; no shared memory.
__global__ void transpose_patch(const float* input, float* output,
                                int rows, int cols) {
  for (int j = 0; j < cols / blockDim.x; ++j) {
    int row = blockIdx.x / 8 * 8 + threadIdx.x % 8;
    int col = (blockIdx.x % 8 * 8 + j) * 128 + threadIdx.x / 8;
    output[col * rows + row] = input[row * cols + col];
  }
}

// dim3 grid((cols + 31) / 32, (rows + 31) / 32);
// dim3 block(32, 8);
// transpose_tiled<<<grid, block>>>(input, output, rows, cols);

__global__ void transpose_tiled(const float* input,
                                float* output,
                                int rows, int cols) {
  __shared__ float tile[32][33];
  int left = blockIdx.x * 32, top = blockIdx.y * 32;
  int x = threadIdx.x;

  for (int y = threadIdx.y; y < 32; y += blockDim.y)
    if (top + y < rows && left + x < cols)
      tile[y][x] = input[(top + y) * cols + left + x];

  __syncthreads();

  for (int y = threadIdx.y; y < 32; y += blockDim.y)
    if (left + y < cols && top + x < rows)
      output[(left + y) * rows + top + x] = tile[x][y];
}
