#!/bin/sh
# Rebuild every artifact behind the gpu-basics note. Needs the CUDA 13.5
# compiler from PyPI (no GPU): python3 -m venv venv &&
#   venv/bin/pip install nvidia-cuda-nvcc==13.5.79 nvidia-cuda-cuobjdump==13.5.76 nvidia-cuda-runtime
# then put venv/lib/python3*/site-packages/nvidia/cu13/bin and .../nvvm/bin on PATH.
set -e
nvcc -cubin -arch=sm_90 -O3 -Xptxas -v kernels.cu -o kernels.cubin 2> results/ptxas.txt
cuobjdump -sass kernels.cubin > kernels.sass
python3 extract.py kernels.sass > programs.json
python3 sim.py sweep > results/sweep.txt
python3 sim.py jitter > results/jitter.txt
python3 sim.py other > results/other.txt
python3 sim.py fixture > ../../../../src/figures/ml/gpu-programming/gpu-basics/warps/reference.json
