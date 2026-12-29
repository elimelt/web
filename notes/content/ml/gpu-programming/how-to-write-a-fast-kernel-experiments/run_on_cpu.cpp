// Runs the kernels of transpose.cu on a CPU, one block at a time, and applies
// the two documented rules to the addresses they really use. No GPU, no
// timing, no caches.
//
// Every thread of a block is a coroutine that stops at __syncthreads(). A
// `float` in the kernel is a Cell that logs who touched it. The k-th access
// of each lane of a warp belongs to one warp instruction, which holds here
// because no loop's length depends on the thread.
#include <ucontext.h>
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <vector>

struct Index { int x, y; };
static Index blockIdx, blockDim, threadIdx;

enum Kind { INPUT, OUTPUT, TILE_WRITE, TILE_READ, KINDS };
struct Access { Kind kind; long word; };
static std::vector<std::vector<Access>> logs;  // one per thread of the block
static int self;

static char *in0, *in1, *out0, *out1, *tile0;
static void touch(const void* p, bool write);

struct Cell {
  unsigned v;
  Cell& operator=(const Cell& o) {
    touch(&o, false);
    touch(this, true);
    v = o.v;
    return *this;
  }
};

static ucontext_t home;
static std::vector<ucontext_t> threads;
static bool barrier = true;
static void sync_threads(void* tile) {
  tile0 = (char*)tile;
  if (barrier) swapcontext(&threads[self], &home);
}

static void touch(const void* p, bool write) {
  const char* a = (const char*)p;
  if (a >= in0 && a < in1) logs[self].push_back({INPUT, (a - in0) / 4});
  else if (a >= out0 && a < out1) logs[self].push_back({OUTPUT, (a - out0) / 4});
  else logs[self].push_back({write ? TILE_WRITE : TILE_READ, (long)((uintptr_t)a / 4)});
}

#define __global__ static
#define __shared__ alignas(4096) static
#define __syncthreads() sync_threads(tile)
#define float Cell
#ifndef SOURCE
#define SOURCE "transpose.cu"
#endif
#include SOURCE
#undef float

using Kernel = void (*)(const Cell*, Cell*, int, int);
static Kernel kernel;
static int rows, cols;
static Cell *input, *output;
static void body() { kernel(input, output, rows, cols); }

struct Count { long instructions = 0, cost = 0, lowest = 1 << 30, highest = 0; };
static Count counts[KINDS];

// Global memory: distinct 32-byte sectors. Shared memory: the most distinct
// words that any one of the 32 banks holds.
static long cost(Kind kind, std::vector<long> w) {
  std::sort(w.begin(), w.end());
  w.erase(std::unique(w.begin(), w.end()), w.end());
  if (kind == INPUT || kind == OUTPUT) {
    for (long& x : w) x /= 8;
    return std::unique(w.begin(), w.end()) - w.begin();
  }
  long bank[32] = {0};
  for (long x : w) ++bank[x % 32];
  return *std::max_element(bank, bank + 32);
}

static void run(Index grid, Index block, bool count) {
  static std::vector<std::vector<char>> stacks;
  const int n = block.x * block.y;
  if ((int)stacks.size() < n) stacks.resize(n, std::vector<char>(32768));
  threads.resize(n);
  logs.assign(n, {});
  blockDim = block;
  for (int by = 0; by < grid.y; ++by)
    for (int bx = 0; bx < grid.x; ++bx) {
      blockIdx = {bx, by};
      for (int t = 0; t < n; ++t) {
        logs[t].clear();
        getcontext(&threads[t]);
        threads[t].uc_stack.ss_sp = stacks[t].data();
        threads[t].uc_stack.ss_size = stacks[t].size();
        threads[t].uc_link = &home;
        makecontext(&threads[t], body, 0);
      }
      // At most one barrier per kernel, so two passes finish every thread.
      const int passes = barrier && kernel == (Kernel)transpose_tiled ? 2 : 1;
      for (int pass = 0; pass < passes; ++pass)
        for (self = 0; self < n; ++self) {
          threadIdx = {self % block.x, self / block.x};
          swapcontext(&home, &threads[self]);
        }
      if (!count) continue;
      std::vector<long> words(32);
      for (int w = 0; w < n; w += 32)
        for (size_t k = 0; k < logs[w].size(); ++k) {
          const Kind kind = logs[w][k].kind;
          for (int l = 0; l < 32; ++l) words[l] = logs[w + l][k].word;
          const long c = cost(kind, words);
          Count& to = counts[kind];
          ++to.instructions;
          to.cost += c;
          to.lowest = std::min(to.lowest, c);
          to.highest = std::max(to.highest, c);
        }
    }
}

// Returns how many elements of the output are not the transpose's.
static long test(const char* name, Kernel k, int r, int c, Index grid, Index block, bool count) {
  kernel = k;
  rows = r;
  cols = c;
  const size_t size = (size_t)r * c;
  input = (Cell*)aligned_alloc(4096, (size * 4 + 4095) / 4096 * 4096);
  output = (Cell*)aligned_alloc(4096, (size * 4 + 4095) / 4096 * 4096);
  for (size_t i = 0; i < size; ++i) {
    input[i].v = (unsigned)i + 1;
    output[i].v = 0;
  }
  in0 = (char*)input, in1 = (char*)(input + size);
  out0 = (char*)output, out1 = (char*)(output + size);
  for (Count& x : counts) x = Count();
  run(grid, block, count);
  long wrong = 0, never = 0;
  for (int i = 0; i < r; ++i)
    for (int j = 0; j < c; ++j) {
      const unsigned got = output[(size_t)j * r + i].v;
      wrong += got != input[(size_t)i * c + j].v;
      never += got == 0;
    }
  printf("%s %d x %d: %ld wrong, %ld never written\n", name, r, c, wrong, never);
  const char* names[] = {"global read", "global write", "tile write", "tile read"};
  if (count)
    for (int i = 0; i < KINDS; ++i)
      if (counts[i].instructions)
        printf("  %-12s %9ld warp instructions %10ld %s, %ld to %ld each\n", names[i], counts[i].instructions, counts[i].cost,
               i < 2 ? "sectors" : "passes", counts[i].lowest, counts[i].highest);
  free(input);
  free(output);
  return wrong;
}

static Index grid_for(int r, int c, int bx, int by) { return {(c + bx - 1) / bx, (r + by - 1) / by}; }

int main(int argc, char** argv) {
  const int n = argc > 1 ? atoi(argv[1]) : 8192;
  const Index row_block = {1024, 1}, small = {32, 8};
#ifdef ONLY_TILED
  return test("transpose_tiled, width 32", transpose_tiled, n, n, grid_for(n, n, 32, 32), small, true) != 0;
#else
  long bad = 0;
  bad += test("transpose_slow", transpose_slow, n, n, {n, 1}, row_block, true);
  bad += test("transpose_reads", transpose_reads, n, n, {n, 1}, row_block, true);
  bad += test("transpose_reads_32x8", transpose_reads_32x8, n, n, grid_for(n, n, 32, 8), small, true);
  if (n == 8192) bad += test("transpose_patch", transpose_patch, n, n, {n, 1}, row_block, true);
  bad += test("transpose_tiled, width 33", transpose_tiled, n, n, grid_for(n, n, 32, 32), small, true);
  // Sizes that don't divide evenly.
  for (Index s : {Index{33, 1000}, Index{1000, 33}, Index{31, 7}, Index{100, 8200}})
    bad += test("transpose_tiled", transpose_tiled, s.x, s.y, grid_for(s.x, s.y, 32, 32), small, false);
  printf("\nExpected to fail:\n");
  test("transpose_slow", transpose_slow, 100, 8200, {100, 1}, row_block, false);
  test("transpose_slow", transpose_slow, 100, 1000, {100, 1}, row_block, false);
  barrier = false;
  test("transpose_tiled without the barrier, threads run one after another", transpose_tiled, 1024, 1024, grid_for(1024, 1024, 32, 32), small, false);
  return bad != 0;
#endif
}
