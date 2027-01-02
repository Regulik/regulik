# Pilot results

Not for publication yet. Numbers come from
[run 53282729966](results/53282729966/summary.md): `ubuntu-24.04` and
`ubuntu-24.04-arm`, 5 repeats, commit in each raw file. Memory is anonymous
memory of the slice in MiB, median; ranges are in the summary.

## Verdict on the main risk

`workerd` does not release Worker Loader memory. There is no eviction. When more
apps have been requested than fit, the kernel kills `workerd`, **every app goes
down**, systemd restarts it and the cycle repeats.

Steady traffic (100 requests/s, uniform over 1000 minimal apps, 1 GiB, 120 s):

| Target | Failed requests x64 / arm64 | Seconds with no successful request |
|---|---|---|
| Regulik | 86 % / 83 % | 101 / 98 of 120 |
| One Node process for all apps | 0 % / 0 % | 0 |
| Regulik with the LRU prototype | 0 % / 0 % | 0 |
| Node process per app | not startable (about 54 fit) | – |

An outage is longer than the 3 s restart delay: before the kill the process
stalls at the limit, and requests sent during the stall fail too.

## Memory

| Per loaded app, anon MiB (x64) | minimal | Hono | ~1 MB bundle |
|---|---|---|---|
| Regulik | 2.01 | 2.30 | 6.91 |
| Node process per app | 16.8 | 17.0 | 27.0 |
| One Node process for all apps | 0.02 | 0.23 | 3.28 |
| Regulik with the LRU prototype (cap 50), averaged over 1000 | 0.14 | 0.16 | 0.41 |

| Apps loaded under 1 GiB before the first failure (x64) | minimal | Hono | ~1 MB |
|---|---|---|---|
| Regulik | 499 | 426 | 141 |
| Node process per app | 54 | 53 | 35 |
| One Node process for all apps | ≥ 5000 | ≥ 5000 | 285 |
| Regulik with the LRU prototype | ≥ 5000 | ≥ 5000 | ≥ 5000 |

- 1000 published, never requested apps: 13 MiB, the same as none published.
- 1000 loaded minimal apps: 2021 MiB after load and after 5 idle minutes.
- 200 releases of **one** app: 16 → 417 MiB. Replaced releases are never freed,
  about 2 MiB per deploy of a minimal app.
- The limit counts every app requested since the last restart, not the apps that
  are active. A crawler that visits each hostname once is enough.

## A second limit on arm64

On `ubuntu-24.04-arm`, with no memory limit and 16 GB of RAM, `workerd` aborts
while loading the 512th Hono or ~1 MB app (all 5 repeats of each):

    V8 fatal error; location = CALL_AND_RETRY_LAST;
    allocation failed: JavaScript heap out of memory

It reproduces in an arm64 Ubuntu 24.04 VM, where the failing isolate's heap was
under 1 MB and `vm.max_map_count` was far from reached. Minimal apps went past
1000. x64 reached 1000 with every profile. The cause is not identified.

## Where Regulik loses

- One Node process for all apps uses less memory per app in every profile and
  fits more apps. It gives up isolation, and Node cannot unload a replaced
  module either; over 200 redeploys of a minimal app it grew by under 2 MiB.
- Latency is indicative only, because targets ran on different VMs. On x64 with
  500 minimal apps, one Node process answered a first request in 0.64 ms p50
  against 4.4 ms for Regulik, and a hot one in 0.17 ms against 0.24 ms. A Node
  process per app had the lowest hot latency, 0.07 ms.
- An idle `workerd` has less anonymous memory than an empty Node server (13 vs
  18 MiB) but more `memory.current` (64 vs 23 MiB), which includes page cache.

## Product problems

1. **No eviction.** `ReleaseWorkers` uses `loader.get()` and nothing ever leaves
   `workerd`'s map (`server/loader.rs` in `v1.20261216.1`, and on `main` on
   2027-01-02). The documentation says loaded memory "can be dropped at any
   time"; today only a restart drops it.
2. **Every deploy leaks the previous release.**
3. **arm64 stops at 511 non-trivial apps** regardless of RAM.
4. The installed units set no memory limit, so on a real server the global OOM
   killer picks the victim.

### Proposed fix (not applied)

Keep a bounded LRU in the Gateway and unload the oldest idle isolate by calling
`abortIsolate()` inside it, as in
[the prototype](harness/prototype/release-workers.ts). It removes the entry from
`workerd`'s map. Before it can ship it needs: a memory budget rather than a
fixed count, handling of streaming responses that are still open, the existing
failed-load generations, tests for named entrypoints behind the wrapper module,
and a look at the error `workerd` logs on each abort. The cost is a cold start
for evicted apps.

An LRU over `loader.load()` stubs does **not** work: a stub cannot be used by
another request, so every cache hit failed.

## Claims so far

| Claim | State |
|---|---|
| "Regulik gives every app a file" | True until the app's first request; after it the app stays in memory. Needs the fix. |
| "An app nobody uses costs almost nothing" | Only if never requested since the last restart or deploy. |
| "A thousand apps on a small server" | False today: 1 GiB holds about 500 minimal or 140 large apps, then crash loop. |
| "Denser than a process per app" | Holds before the limit: 4–9× more apps under 1 GiB. Containers not measured yet. |
| "Denser than one server process" | False. |

## Limitations

- No container, Caddy or Control; no Dokku, Coolify, Bun or Deno yet.
- On the x64 runners CPUs 0-1 are two threads of one core; on arm64 two cores.
- `MemoryMax=1G` is the whole slice; no OS reserve is subtracted.
- The load generator holds at most 64 connections; during a stall requests queue
  in it, so the split between refused, reset and timed out is not meaningful.
  Whether they failed is.
- One of the 5 x64 Regulik repeats lost the minimal capacity measurement to a
  harness race (fixed since), so that cell has n=4.
- The apps are synthetic and allocate nothing per request.
- [Run 53276949499](results/53276949499) is the first pilot run, superseded only
  because the harness then recorded neither crash logs nor an error timeline.
