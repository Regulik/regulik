# Plan

Goal: find out whether the facts support "Coolify gives every app a container.
Regulik gives every app a file", including where Regulik loses.

## Known before measuring

`workerd 1.20261216.1` keeps every worker loaded with `loader.get()` in a map
(`src/workerd/server/server/loader.rs`). An entry leaves the map only when the
isolate aborts itself or exceeds a per-isolate heap limit. There is no LRU and
no eviction under memory pressure, whatever the comment in `workerd.capnp` says.
The Gateway uses `loader.get()` and never unloads anything.

## Hypotheses

| #  | Hypothesis                                                                              | Experiment                                                     | Marketing claim it decides                |
| -- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------- |
| H1 | A published, never requested app costs no memory.                                       | Memory with 1000 published and 0 loaded.                       | "An idle app is a file"                   |
| H2 | A loaded app is much cheaper than a process or a container per app.                     | Anon and PSS per loaded app.                                   | "Every app a file", density vs Coolify    |
| H3 | Memory of an app that became idle is released.                                          | Idle after load; redeploys of one app.                         | "An app nobody uses costs almost nothing" |
| H4 | With more apps than fit, Regulik evicts and keeps serving.                              | Apps until failure under 1 GiB; steady traffic over 1000 apps. | "A thousand apps on a small server"       |
| H5 | Regulik beats one Node process hosting all apps.                                        | Same runs with `node-single`.                                  | Any claim of a unique advantage           |
| H6 | The Gateway can bound memory without a new runtime.                                     | `regulik-lru-prototype`.                                       | Whether H4 is fixable                     |
| H7 | The idle platform stack fits a 1 GB server with room to spare.                          | Full stack after `ruli server install`.                        | "Runs on a $5 server"                     |
| H8 | First and repeated requests stay fast with 1 %, 10 % and 100 % of apps active.          | Open-loop load per active share.                               | "Starts on demand"                        |
| H9 | Per app, Regulik is cheaper per month than the alternatives at 1–1000 rarely used apps. | Cost model from measured capacity and official prices.         | Any price claim                           |

## Metrics

- cgroup v2 of one slice: `memory.current`, `memory.stat` (anon, file, kernel),
  `memory.events` (oom, oom_kill), `cpu.stat`.
- PSS summed over the processes of the slice. RSS is never summed.
- Failed requests by cause, service restarts, latency p50/p95/p99.
- Marginal memory per app: (anon at the largest stage − anon at zero) / apps.

## Method

- One target per job on a clean VM; 5 repeats on `ubuntu-24.04` and
  `ubuntu-24.04-arm` (4 vCPU, 16 GB).
- Swap off. Services in one slice with `AllowedCPUs=0,1`; the load generator is
  outside the slice on CPUs 2,3. Small servers are emulated with `MemoryMax`.
- The same bundle files run on every target. Profiles: minimal `fetch`, Hono
  with HTML and JSON, and a bundle just under 1,000,000 bytes.
- Latency is compared only inside one job. In the full matrix a separate latency
  job runs all targets on one VM in rotated order.
- Report median and range.

## Pilot (this stage)

Targets: Regulik, Node process per app, one Node process for all apps, and the
LRU prototype. Experiments: H1–H6. Regulik runs without its container, Caddy and
Control.

## Full matrix (after confirmation)

- H7: `ruli server install` on the runner, idle memory and CPU of Caddy,
  Gateway, Control and Podman. If the installer refuses the runner, reproduce
  its units and container options and list the differences.
- More targets: Bun or Deno process per app; container per app; Node per app
  with systemd socket activation and idle exit (the strong "scale to zero"
  alternative, with its cold start); Dokku and Coolify platform overhead idle
  and per app, or a plain statement that installation failed.
- Capacity at 1, 2 and 4 GiB, minus a measured OS reserve; scale past 1000 until
  failure where it makes sense.
- H8: 1 %, 10 % and 100 % active apps.
- H9: VPS prices from official pages with date; Heroku, Railway, Cloudflare
  Workers and Vercel computed from official price lists, never benchmarked.
  Sensitivity to active share, bundle size, memory per app and VPS price.
- Deliverables: `REPORT.md`, claim table (allowed / with a caveat / not
  allowed), `chart-data.json`, list of product problems.

## Trade-offs the report must state

- One Node process for all apps gives up independent releases (a module cannot
  be unloaded), isolation and fault containment.
- Regulik also shares one process: one OOM stops every app.
