// Asks NCCL's tuner for its estimates on DGX H100 machines, with the channels
// assumed below, and prints them as JSON. GPUs: 8 to 1024, 8 to a machine.
#include "tuning.cc"

int main() {
  printf("{\n \"note\": \"NCCL v2.28.9-1 tuning.cc compiled for the CPU; us and GB/s; time_us by size in bytes; -1 is not offered\",\n \"runs\": [");
  bool first = true;
  for (int nodes = 1; nodes <= 128; nodes *= 2) {
    ncclTopoSystem topo{4};
    ncclComm c{};
    c.rank = 1; // rank 0 would only log more
    c.nNodes = nodes; c.nRanks = 8 * nodes;
    c.minCompCap = 90;
    c.cpuArch = NCCL_TOPO_CPU_ARCH_X86; c.cpuVendor = NCCL_TOPO_CPU_VENDOR_INTEL;
    c.maxTreePattern = 1; // balanced tree
    c.topo = &topo;
    // Assumed channels, picked from the speeds that search.cc tries on Hopper.
    // One machine: 12 rings or trees of 30 GB/s (NCCL counts 370.8 GB/s of NVLink
    // per GPU), 8 NVLS channels of 50, 60 with the switch. Several: one channel
    // of 48 GB/s for each of the 8 network adapters.
    ncclTopoGraph line = nodes == 1 ? ncclTopoGraph{12, 30, 30, 0, PATH_NVL, PATH_PIX, 1} : ncclTopoGraph{8, 48, 48, 0, PATH_NVL, PATH_PXB, 1};
    ncclTopoGraph nvls = nodes == 1 ? ncclTopoGraph{8, 50, 60, 0, PATH_NVL, PATH_PIX, 0} : ncclTopoGraph{8, 48, 48, 0, PATH_NVL, PATH_PXB, 0};
    c.nChannels = 2 * line.nChannels; // connect.cc doubles them
    ncclTopoGraph* graphs[NCCL_NUM_ALGORITHMS] = {&line, &line, &line, &line, &nvls, &nvls, &line};
    ncclTopoInitTunerConstants(&c);
    ncclTopoTuneModel(&c, 90, 90, graphs);
    int algos[] = {NCCL_ALGO_TREE, NCCL_ALGO_RING, NCCL_ALGO_NVLS, NCCL_ALGO_NVLS_TREE};
    for (int coll : {(int)ncclFuncAllReduce, (int)ncclFuncAllGather})
      for (int a : algos)
        for (int p = 0; p < NCCL_NUM_PROTOCOLS; p++) {
          if (c.bandwidths[coll][a][p] == 0) continue;
          printf("%s\n  {\"gpus\": %d, \"coll\": \"%s\", \"algo\": \"%s\", \"proto\": \"%s\", \"lat_us\": %.6g, \"bw\": %.6g, \"time_us\": {", first ? "" : ",",
                 c.nRanks, ncclFuncStr[coll], ncclAlgoStr[a], ncclProtoStr[p], c.latencies[coll][a][p], c.bandwidths[coll][a][p]);
          first = false;
          for (int e = 10; e <= 34; e += 2) {
            float t;
            ncclTopoGetAlgoTime(&c, coll, a, p, (size_t)1 << e, 1, &t);
            printf("%s\"%zu\": %.6g", e > 10 ? ", " : "", (size_t)1 << e, t);
          }
          printf("}}");
        }
  }
  printf("\n ]\n}\n");
}
