# Benchmarks

Measures what an application costs on one server under Regulik and under the
alternatives. The current stage is the pilot described in [PLAN.md](PLAN.md); its findings are
in [PILOT.md](PILOT.md).
Nothing here is published until the full matrix has run.

## Run on GitHub

Push a branch named `bench/**` with a change in `benchmarks/harness/` or
`.github/workflows/bench.yml`. Each target runs on a clean `ubuntu-24.04` and
`ubuntu-24.04-arm` runner, five times.

```sh
gh run watch <run-id>
gh run download <run-id> --dir benchmarks/results/<run-id>
node benchmarks/analyze.ts benchmarks/results/<run-id>
```

Commit the raw JSON: GitHub deletes artifacts after a while.

## Run on a VPS

Use a disposable Ubuntu 24.04 VM with at least 4 vCPU. The harness turns swap
off, drops page caches, starts up to a thousand systemd units and triggers the
OOM killer inside its own slice. Install the Node version from `.nvmrc` and
`libatomic1`, then:

```sh
npm ci --ignore-scripts && npm run build
sudo bash benchmarks/harness/run.sh
```

The run expects CPUs 2-3 to be free for the load generator and pins the measured
services to CPUs 0-1. A 2 vCPU server cannot run it unchanged.

## What the pilot does not do

- Regulik runs as the `workerd` binary in a systemd unit, not in the rootless
  Podman container the installer creates. Caddy, Control and Podman are absent.
- `regulik-lru-prototype` is **not the product**. It swaps
  [one Gateway file](harness/prototype/release-workers.ts) at build time to test
  whether the Gateway could bound its memory.
