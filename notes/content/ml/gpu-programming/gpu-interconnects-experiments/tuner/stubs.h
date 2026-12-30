// The few definitions tuning.cc needs, copied from NCCL v2.28.9-1's headers
// (nccl_tuner.h, graph.h, topo.h, device.h, comm.h). ncclComm and
// ncclTopoGraph hold only the fields that tuning.cc reads.
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <strings.h>

typedef enum { ncclSuccess = 0, ncclInvalidUsage = 5 } ncclResult_t;
typedef enum { ncclFuncBroadcast, ncclFuncReduce, ncclFuncAllGather, ncclFuncReduceScatter, ncclFuncAllReduce, NCCL_NUM_FUNCTIONS } ncclFunc_t;
typedef void (*ncclDebugLogger_t)();
#include "tuner_v5.h"
enum { NCCL_ALGO_TREE, NCCL_ALGO_RING, NCCL_ALGO_COLLNET_DIRECT, NCCL_ALGO_COLLNET_CHAIN, NCCL_ALGO_NVLS, NCCL_ALGO_NVLS_TREE, NCCL_ALGO_PAT, NCCL_NUM_ALGORITHMS };
enum { NCCL_PROTO_LL, NCCL_PROTO_LL128, NCCL_PROTO_SIMPLE, NCCL_NUM_PROTOCOLS };
enum { NCCL_HW_NVLINK, NCCL_HW_PCI, NCCL_HW_NET };
enum { NCCL_VOLTA_COMPCAP_IDX, NCCL_AMPERE_COMPCAP_IDX, NCCL_HOPPER_COMPCAP_IDX, NCCL_BLACKWELL_COMPCAP_IDX, NCCL_NUM_COMPCAPS };
typedef ncclTunerConstants_v5_t ncclTunerConstants_t;

#define WARP_SIZE 32
#define NCCL_MAX_NTHREADS 640
#define NCCL_SIMPLE_MAX_NTHREADS 512
#define NCCL_LL_MAX_NTHREADS 512
#define NCCL_LL128_MAX_NTHREADS 640
#define NCCL_LL_THREAD_THRESHOLD 8
#define NCCL_LL128_THREAD_THRESHOLD 8
#define NCCL_SIMPLE_THREAD_THRESHOLD 64
#define NCCL_MAX_DEV_WORK_BATCH_COLLS 62
#define PCI_BW 12.0
#define LINK_NVL 1
#define PATH_NVL 1
#define PATH_NVB 2
#define PATH_PIX 4
#define PATH_PXB 5
#define PATH_PXN 7
#define NCCL_TOPO_CPU_ARCH_X86 1
#define NCCL_TOPO_CPU_ARCH_POWER 2
#define NCCL_TOPO_CPU_VENDOR_INTEL 1
#define NCCL_TOPO_CPU_VENDOR_AMD 2
#define NCCL_TOPO_CPU_VENDOR_MIXED 4
#define NCCL_TOPO_PATTERN_TREE 3
#define NCCL_NET_DEVICE_HOST 0
#define CUDART_VERSION 12080
#define DIVUP(x, y) (((x) + (y) - 1) / (y))
#define NCCL_PARAM(name, env, def) static int64_t ncclParam##name() { return def; }
#define NCCLCHECK(call) do { ncclResult_t r_ = (call); if (r_ != ncclSuccess) return r_; } while (0)
#define INFO(...) do {} while (0)
#define WARN(...) do {} while (0)

static inline int log2i(size_t n) { int l = 0; while (n >>= 1) l++; return l; }
static inline const char* ncclGetEnv(const char*) { return nullptr; }

static const char* ncclFuncStr[] = {"Broadcast", "Reduce", "AllGather", "ReduceScatter", "AllReduce"};
static const char* ncclAlgoStr[] = {"Tree", "Ring", "CollNetDirect", "CollNetChain", "NVLS", "NVLSTree", "PAT"};
static const char* ncclProtoStr[] = {"LL", "LL128", "Simple"};

struct ncclTopoSystem { int nvs; };
static inline ncclResult_t ncclTopoGetNvsCount(ncclTopoSystem* t, int* n) { *n = t->nvs; return ncclSuccess; }

struct ncclTopoGraph { int nChannels; float bwIntra, bwInter, latencyInter; int typeIntra, typeInter, sameChannels; };
struct ncclCollNet { void *iallgather, *ireducescatter; };
struct ncclNodeRanks { int localRanks; };
struct ncclComm {
  int rank, nNodes, nRanks, nChannels, minCompCap, cpuArch, cpuVendor, netDeviceType, maxTreePattern, collNetHeadsNum;
  int* rankToNode;
  ncclNodeRanks* nodeRanks;
  ncclCollNet* ncclCollNet;
  struct { int collnetEnable; } config;
  ncclTopoSystem* topo;
  ncclTunerConstants_t tunerConstants;
  int maxThreads[NCCL_NUM_ALGORITHMS][NCCL_NUM_PROTOCOLS];
  int64_t threadThresholds[NCCL_NUM_ALGORITHMS][NCCL_NUM_PROTOCOLS];
  float latencies[NCCL_NUM_FUNCTIONS][NCCL_NUM_ALGORITHMS][NCCL_NUM_PROTOCOLS];
  float bandwidths[NCCL_NUM_FUNCTIONS][NCCL_NUM_ALGORITHMS][NCCL_NUM_PROTOCOLS];
};
