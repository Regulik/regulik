#!/usr/bin/env bash
# One-command pilot run on a disposable Ubuntu 24.04 VM (for example a cheap
# VPS). It turns swap off, drops page caches and starts many systemd units.
# Usage: sudo bash benchmarks/harness/run.sh [repeats]
set -euo pipefail

repeats=${1:-5}
node=$(command -v node) || { echo "Install Node $(cat .nvmrc) first" >&2; exit 1; }
[ "$(id -u)" = 0 ] || { echo "Run as root" >&2; exit 1; }

swapoff -a
ulimit -n 65536
out=benchmarks/results/vm-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$out"

targets=(regulik regulik-lru-prototype node-per-app node-single)
for repeat in $(seq "$repeats"); do
  # Rotate the order so that no target always runs first.
  for i in 0 1 2 3; do
    target=${targets[(i + repeat) % 4]}
    taskset -c 2,3 "$node" benchmarks/harness/main.ts --target "$target" --repeat "$repeat" \
      --out "$out/$target-$repeat.json" || echo "$target #$repeat failed" >&2
  done
done
echo "Results: $out"
