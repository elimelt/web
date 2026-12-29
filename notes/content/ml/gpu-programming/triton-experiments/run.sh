#!/bin/sh
# Rebuilds compiled.json and the listings of the Triton note. No GPU needed:
#   python3 -m venv venv && venv/bin/pip install torch==2.16.0 numpy \
#     triton==3.9.0 nvidia-cuda-nvcc==13.5.79.post1 \
#     nvidia-cuda-nvdisasm==13.5.76 nvidia-cuda-runtime==13.2.86
# then put venv/bin and, under venv/lib/python3*/site-packages/nvidia/cu13,
# the folders bin and nvvm/bin on PATH.
set -e
cd "$(dirname "$0")"
python3 -W ignore record.py > compiled.new
mv compiled.new compiled.json
