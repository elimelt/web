#!/bin/sh
# Runs the functions of Kubernetes v1.38.0 and opencontainers/cgroups themselves, cut unchanged
# out of their source files, over a range of requests. Prints the JSON that convert.ts is tested against.
# Usage: convert-ref.sh > convert-ref.json   (needs go, curl and network access to raw.githubusercontent.com)
set -eu
dir=$(mktemp -d)
k8s=https://raw.githubusercontent.com/kubernetes/kubernetes/v1.38.0/pkg/kubelet/cm
curl -sfL "$k8s/helpers_linux.go" -o "$dir/helpers.txt"
curl -sfL "$k8s/cgroup_manager_linux.go" -o "$dir/manager.txt"
curl -sfL https://raw.githubusercontent.com/opencontainers/cgroups/main/utils.go -o "$dir/utils.txt"
cut_func() { sed -n "/^func $2(/,/^}/p" "$dir/$1.txt"; }
{
  cat <<'GO'
package main

import (
	"encoding/json"
	"math"
	"os"
)

const (
	MinShares      = 2
	MaxShares      = 262144
	SharesPerCPU   = 1024
	MilliCPUToCPU  = 1000
	QuotaPeriod    = 100000
	MinQuotaPeriod = 1000
)

GO
  cut_func helpers MilliCPUToShares
  # the feature gate that lets a node set another period is on, and its default is 100 ms
  cut_func helpers MilliCPUToQuota | sed '/DefaultFeatureGate/,/^\t}/d'
  cut_func manager getCPUWeight
  cut_func utils ConvertCPUSharesToCgroupV2Value
  cat <<'GO'

func main() {
	rows := [][]int64{}
	for _, m := range []int64{0, 1, 2, 5, 9, 10, 11, 50, 51, 100, 200, 250, 300, 500, 750, 999, 1000, 1500, 2000, 4000, 7777, 16000, 64000, 255999, 256000, 300000} {
		s := MilliCPUToShares(m)
		rows = append(rows, []int64{m, int64(s), int64(getCPUWeight(&s)), int64(ConvertCPUSharesToCgroupV2Value(s)), MilliCPUToQuota(m, QuotaPeriod)})
	}
	_ = math.Pi
	json.NewEncoder(os.Stdout).Encode(rows)
}
GO
} > "$dir/main.go"
cd "$dir" && go run main.go
