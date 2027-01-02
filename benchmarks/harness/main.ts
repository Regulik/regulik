// Pilot: memory per application, eviction and behaviour at the memory limit.
// Runs as root on a disposable Linux VM with systemd and cgroup v2.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { arch, cpus, release, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import {
  type Directories,
  prepare,
  type Profile,
  profiles,
  publish,
  templates,
} from "./apps.ts";
import {
  anchor,
  availableMemory,
  dropCaches,
  fatalLog,
  limit,
  restarts,
  sample,
  stopUnits,
} from "./cgroup.ts";
import { percentiles, type Reply } from "./http.ts";
import {
  createTarget,
  lruCapacity,
  sharedUnit,
  type Target,
  type TargetName,
  targetNames,
} from "./targets.ts";

const { values } = parseArgs({
  options: {
    target: { type: "string" },
    repeat: { type: "string", default: "1" },
    out: { type: "string" },
    quick: { type: "boolean", default: false },
  },
});

const targetName = targetNames.find((name) => name === values.target);
if (!targetName || !values.out) {
  throw new Error("Usage: --target " + targetNames.join("|") + " --out file");
}

const name: TargetName = targetName;
const out: string = values.out;
const quick = values.quick;

const GiB = 1024 ** 3;
const memoryLimit = 1 * GiB;
const hostReserve = 1.5 * GiB;
const settleMs = quick ? 1000 : 5000;
const idleMinutes = quick ? 1 : 5;
const trafficSeconds = quick ? 20 : 120;
const trafficRate = 100;
const trafficApps = 1000;
const redeploys = quick ? 40 : 200;
// Load generator on CPUs 2-3, measured services on 0-1.
const serviceCpus = "0,1";

const stages = quick ? [0, 1, 10, 50] : [0, 1, 10, 50, 100, 250, 500, 1000];
const capacityCap = quick ? 100 : 5000;

function command(program: string, args: string[]): string {
  return execFileSync(program, args, { encoding: "utf8" }).trim();
}

const result: Record<string, unknown> = {
  schemaVersion: 1,
  target: name,
  repeat: Number(values.repeat),
  status: "running",
  meta: {
    commit: process.env.GITHUB_SHA ??
      command("git", ["-c", "safe.directory=*", "rev-parse", "HEAD"]),
    runId: process.env.GITHUB_RUN_ID ?? "local",
    startedAt: new Date().toISOString(),
    runnerImage: (process.env.ImageOS ?? "unknown") + " " +
      (process.env.ImageVersion ?? ""),
    arch: arch(),
    kernel: release(),
    cpu: cpus()[0]?.model || command("lscpu", []),
    cpuTopology: command("lscpu", ["-e=CPU,CORE,SOCKET"]),
    cpuCount: cpus().length,
    maxMapCount: Number(
      command("cat", ["/proc/sys/vm/max_map_count"]),
    ),
    memoryBytes: totalmem(),
    node: process.versions.node,
    workerd: command("node_modules/.bin/workerd", ["--version"]),
    systemd: command("systemctl", ["--version"]).split("\n")[0],
    quick,
  },
  parameters: {
    memoryLimit,
    serviceCpus,
    settleMs,
    idleMinutes,
    trafficSeconds,
    trafficRate,
    trafficApps,
    redeploys,
    stages,
    lruCapacity: name === "regulik-lru-prototype" ? lruCapacity : null,
  },
  scale: [],
  published: [],
  idle: [],
  capacity: [],
  traffic: null,
  redeploy: [],
};

function record(
  key: "scale" | "published" | "idle" | "capacity" | "redeploy",
  row: object,
) {
  (result[key] as object[]).push(row);
  console.log(key, JSON.stringify(row));

  return save();
}

// Written after every step so a crash or OOM keeps what was measured.
function save(): Promise<void> {
  return writeFile(out, JSON.stringify(result, null, 2) + "\n");
}

const marker = (index: number, revision = 1) => `app${index}r${revision}`;

interface Fixture {
  readonly target: Target;
  readonly directories: Directories;
  readonly artifacts: string[];
  readonly template: string;
}

let previous: string | null = null;

async function fresh(
  template: string,
  published: number,
  memoryMax: number | null,
  restart: "no" | "always",
): Promise<Fixture> {
  stopUnits();
  if (previous) await rm(previous, { recursive: true, force: true });

  const root = previous = await mkdtemp(join(tmpdir(), "regbench-"));
  const directories = await prepare(root);
  const artifacts: string[] = [];

  for (let i = 0; i < published; i++) {
    artifacts.push(await publish(directories, template, i));
  }

  const target = await createTarget(name, root, directories);
  limit({ memoryMax, cpus: serviceCpus });
  dropCaches();
  await target.start(restart);

  return { target, directories, artifacts, template };
}

async function artifact(fixture: Fixture, index: number): Promise<string> {
  fixture.artifacts[index] ??= await publish(
    fixture.directories,
    fixture.template,
    index,
  );

  return fixture.artifacts[index];
}

// Memory as applications are published and then loaded, without a limit.
async function scale(profile: Profile, template: string): Promise<void> {
  const largest = stages.at(-1) ?? 0;
  const fixture = await fresh(template, largest, null, "no");
  await sleep(settleMs);
  await record("scale", {
    profile,
    published: largest,
    loaded: 0,
    memory: sample(),
  });

  const startedAt = new Date();
  const killedBefore = sample().oomKill;
  let loaded = 0;

  for (const stage of stages.filter((n) => n > 0)) {
    const first: number[] = [];
    let stopped: string | null = null;

    while (loaded < stage && !stopped) {
      const reply = await fixture.target.load(
        loaded,
        await artifact(fixture, loaded),
        marker(loaded),
      );

      if (!reply.ok) stopped = "request-failed:" + reply.failure;
      else if (availableMemory() < hostReserve) stopped = "host-memory";

      if (reply.ok) {
        first.push(reply.ms);
        loaded++;
      }
    }

    const repeated: number[] = [];

    for (let i = 0; i < loaded && !stopped; i++) {
      const reply = await fixture.target.request(i, marker(i));
      repeated.push(reply.ms);
    }

    // The most recently used application, so it is loaded in every target.
    const hot: number[] = [];

    for (let i = 0; i < 200 && loaded > 0 && !stopped; i++) {
      const reply = await fixture.target.request(
        loaded - 1,
        marker(loaded - 1),
      );
      hot.push(reply.ms);
    }

    await sleep(settleMs);
    await record("scale", {
      profile,
      published: largest,
      loaded,
      stopped,
      oomKills: sample().oomKill - killedBefore,
      log: stopped && fixture.target.shared
        ? fatalLog(sharedUnit, startedAt)
        : [],
      // For node-per-app the first request includes the process start.
      firstMs: percentiles(first),
      // One pass over every loaded app in order: the worst case for an LRU.
      roundRobinMs: percentiles(repeated),
      hotMs: percentiles(hot),
      memory: sample(),
    });
    if (stopped) break;
  }

  if (profile !== "minimal") return;

  for (let minute = 1; minute <= idleMinutes; minute++) {
    await sleep(60_000);
    await record("idle", { loaded, minute, memory: sample() });
  }
}

// How many applications load under the limit before something fails.
async function capacity(profile: Profile, template: string): Promise<void> {
  const startedAt = new Date();
  const fixture = await fresh(template, 0, memoryLimit, "no");
  const before = sample().oomKill;
  let loaded = 0;
  let failure: string | null = null;
  let last = sample();

  while (loaded < capacityCap && !failure) {
    const reply = await fixture.target.load(
      loaded,
      await artifact(fixture, loaded),
      marker(loaded),
    );

    if (!reply.ok) failure = reply.failure ?? "unknown";
    else if (sample().oomKill > before) failure = "another process killed";
    else loaded++;

    if (loaded % 10 === 0) last = sample();
  }

  // The kernel can take a while to finish a kill after a request has failed.
  if (failure) await sleep(settleMs);
  const oomKills = sample().oomKill - before;

  await record("capacity", {
    profile,
    memoryLimit,
    loaded,
    stopped: oomKills > 0 ? "oom-kill" : failure ? "request-failed" : "cap",
    failure,
    lastSample: last,
    oomKills,
    log: failure && fixture.target.shared
      ? fatalLog(sharedUnit, startedAt)
      : [],
  });
}

// Memory of a started server before and after publishing, with no requests.
async function published(template: string): Promise<void> {
  for (const count of [0, trafficApps]) {
    const fixture = await fresh(template, count, null, "no");
    await sleep(settleMs);

    if (!fixture.target.shared) return;

    await record("published", { published: count, memory: sample() });
  }
}

function outcome(
  reply: Reply,
): "ok" | "refused" | "reset" | "timeout" | "other" {
  if (reply.ok) return "ok";
  if (reply.failure === "ECONNREFUSED") return "refused";
  if (reply.failure === "ECONNRESET") return "reset";

  return reply.failure === "timeout" ? "timeout" : "other";
}

// Uniform traffic over many apps under the limit, restarting like production.
async function traffic(template: string): Promise<void> {
  const fixture = await fresh(template, trafficApps, memoryLimit, "always");
  const before = sample();

  if (!fixture.target.shared) {
    let started = 0;

    while (started < trafficApps && sample().oomKill === before.oomKill) {
      const reply = await fixture.target.load(
        started,
        await artifact(fixture, started),
        marker(started),
      );
      if (!reply.ok) break;

      started++;
    }

    result.traffic = { skipped: "apps-do-not-fit", apps: trafficApps, started };
    await save();
    return;
  }

  let seed = 42;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const latencies: number[] = [];
  const pending: Promise<void>[] = [];
  const failed: Record<string, number> = {};
  // Outcomes by the second in which a request was sent.
  const timeline = Array.from(
    { length: trafficSeconds },
    () => ({ ok: 0, refused: 0, reset: 0, timeout: 0, other: 0 }),
  );
  let errors = 0;
  const total = trafficSeconds * trafficRate;
  const startedAt = performance.now();

  // Open loop: a restarting server does not slow the arrival of requests.
  for (let i = 0; i < total; i++) {
    const wait = startedAt + i * 1000 / trafficRate - performance.now();
    if (wait > 0) await sleep(wait);

    const app = Math.floor(random() * trafficApps);
    const bucket = timeline[Math.floor(i / trafficRate)];
    pending.push(
      fixture.target.request(app, marker(app)).then((reply: Reply) => {
        if (bucket) bucket[outcome(reply)]++;
        if (reply.ok) {
          latencies.push(reply.ms);
          return;
        }

        errors++;
        const reason = reply.failure ?? "unknown";
        failed[reason] = (failed[reason] ?? 0) + 1;
      }),
    );
  }

  await Promise.all(pending);
  const after = sample();

  result.traffic = {
    apps: trafficApps,
    rate: trafficRate,
    seconds: trafficSeconds,
    requests: total,
    errors,
    errorKinds: failed,
    timeline,
    restarts: restarts(sharedUnit),
    oomKills: after.oomKill - before.oomKill,
    cpuUsec: after.cpuUsec - before.cpuUsec,
    latencyMs: percentiles(latencies),
    memory: after,
  };
  console.log("traffic", JSON.stringify(result.traffic));
  await save();
}

// Whether replaced releases of one application are released.
async function redeploy(template: string): Promise<void> {
  const fixture = await fresh(template, 1, null, "no");
  await fixture.target.load(0, await artifact(fixture, 0), marker(0));
  await sleep(settleMs);
  await record("redeploy", { releases: 1, memory: sample() });

  for (let revision = 2; revision <= redeploys + 1; revision++) {
    const next = await publish(fixture.directories, template, 0, revision);
    const reply = await fixture.target.redeploy(0, next, marker(0, revision));
    if (!reply.ok) throw new Error("Redeploy failed at " + revision);

    if ((revision - 1) % 20 === 0) {
      await sleep(settleMs);
      await record("redeploy", { releases: revision, memory: sample() });
    }
  }
}

anchor();
const source = await templates();
result.bundleBytes = Object.fromEntries(
  profiles.map((p) => [p, Buffer.byteLength(source[p])]),
);

const failures: string[] = [];

const experiments: [string, () => Promise<void>][] = [
  ["published", () => published(source.minimal)],
  ...profiles.map((p): [string, () => Promise<void>] => [
    "capacity-" + p,
    () => capacity(p, source[p]),
  ]),
  ["traffic", () => traffic(source.minimal)],
  ["redeploy", () => redeploy(source.minimal)],
  ...profiles.map((p): [string, () => Promise<void>] => [
    "scale-" + p,
    () => scale(p, source[p]),
  ]),
];

for (const [experiment, run] of experiments) {
  try {
    await run();
  } catch (error) {
    failures.push(experiment + ": " + String(error));
    console.error(experiment, error);
  }

  await save();
}

stopUnits();
result.status = failures.length ? "failed" : "completed";
result.failures = failures;
await save();

// Fail the job only after the result file is complete.
if (failures.length) process.exitCode = 1;
