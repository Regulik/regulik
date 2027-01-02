// Builds tables and chart data from raw pilot results.
// Usage: node benchmarks/analyze.ts benchmarks/results/<run-id>
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import * as v from "valibot";

const memory = v.object({
  current: v.number(),
  anon: v.number(),
  file: v.number(),
  pss: v.number(),
  oomKill: v.number(),
});
const latency = v.object({
  p50: v.nullable(v.number()),
  p95: v.nullable(v.number()),
  p99: v.nullable(v.number()),
});
const result = v.object({
  target: v.string(),
  status: v.string(),
  meta: v.object({
    arch: v.string(),
    commit: v.string(),
    runnerImage: v.string(),
    kernel: v.string(),
    quick: v.boolean(),
  }),
  scale: v.array(v.object({
    profile: v.string(),
    loaded: v.number(),
    stopped: v.optional(v.nullable(v.string())),
    oomKills: v.optional(v.number()),
    log: v.optional(v.array(v.string())),
    firstMs: v.optional(latency),
    roundRobinMs: v.optional(latency),
    hotMs: v.optional(latency),
    memory,
  })),
  published: v.array(v.object({ published: v.number(), memory })),
  idle: v.array(
    v.object({ loaded: v.number(), minute: v.number(), memory }),
  ),
  capacity: v.array(v.object({
    profile: v.string(),
    loaded: v.number(),
    stopped: v.string(),
    failure: v.nullable(v.string()),
    log: v.array(v.string()),
  })),
  traffic: v.nullable(v.union([
    v.object({ skipped: v.string(), started: v.number() }),
    v.object({
      requests: v.number(),
      errors: v.number(),
      restarts: v.number(),
      oomKills: v.number(),
      latencyMs: latency,
      errorKinds: v.record(v.string(), v.number()),
      timeline: v.array(v.object({ ok: v.number() })),
    }),
  ])),
  redeploy: v.array(v.object({ releases: v.number(), memory })),
});
type Result = v.InferOutput<typeof result>;

const directory = process.argv[2];
if (!directory) throw new Error("Usage: analyze.ts <results directory>");

const entries = await readdir(directory, { recursive: true });
const runs: Result[] = [];

for (const entry of entries.filter((name) => name.endsWith(".json")).sort()) {
  if (basename(entry) === "chart-data.json") continue;

  const text = await readFile(join(directory, entry), "utf8");
  runs.push(v.parse(result, JSON.parse(text)));
}

interface Spread {
  readonly n: number;
  readonly median: number;
  readonly min: number;
  readonly max: number;
}

function spread(values: number[]): Spread {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = (sorted.length - 1) / 2;
  const low = sorted[Math.floor(middle)] ?? NaN;
  const high = sorted[Math.ceil(middle)] ?? NaN;

  return {
    n: sorted.length,
    median: (low + high) / 2,
    min: sorted[0] ?? NaN,
    max: sorted.at(-1) ?? NaN,
  };
}

// One measured value of one run, identified by the columns it belongs to.
interface Point {
  readonly metric: string;
  readonly profile: string;
  readonly arch: string;
  readonly target: string;
  readonly x: number;
  readonly value: number;
}

interface Stop {
  readonly experiment: string;
  readonly profile: string;
  readonly arch: string;
  readonly target: string;
  readonly loaded: number;
  readonly reason: string;
  readonly log: string;
}

const points: Point[] = [];
const stops: Stop[] = [];
const MiB = 1024 ** 2;

for (const run of runs) {
  const add = (metric: string, profile: string, x: number, value: number) =>
    points.push({
      metric,
      profile,
      arch: run.meta.arch,
      target: run.target,
      x,
      value,
    });

  // A stage that stopped early is reported below, not mixed into the tables.
  const complete = run.scale.filter((row) => !row.stopped);

  for (const row of complete) {
    // The first row of a profile is "published, nothing loaded".
    add("anon MiB", row.profile, row.loaded, row.memory.anon / MiB);
    add(
      "memory.current MiB",
      row.profile,
      row.loaded,
      row.memory.current / MiB,
    );
    add("PSS MiB", row.profile, row.loaded, row.memory.pss / MiB);
    const hot = row.hotMs?.p50;
    if (typeof hot === "number") {
      add("hot p50 ms", row.profile, row.loaded, hot);
    }
    const first = row.firstMs?.p50;
    if (typeof first === "number") {
      add("first request p50 ms", row.profile, row.loaded, first);
    }
  }

  for (const profile of new Set(complete.map((row) => row.profile))) {
    const rows = complete.filter((row) => row.profile === profile);
    const start = rows[0];
    const end = rows.at(-1);

    if (start && end && end.loaded > 0) {
      const perApp = (end.memory.anon - start.memory.anon) / end.loaded / MiB;
      add("anon MiB per loaded app", profile, 0, perApp);
    }
  }

  for (const row of run.scale.filter((row) => row.stopped)) {
    stops.push({
      experiment: "scale, no limit",
      profile: row.profile,
      arch: run.meta.arch,
      target: run.target,
      loaded: row.loaded,
      reason: row.stopped ?? "",
      log: row.log?.find((line) => /fatal/i.test(line)) ?? "",
    });
  }

  for (const row of run.published) {
    add(
      "published, not requested: anon MiB",
      "minimal",
      row.published,
      row.memory.anon / MiB,
    );
  }

  for (const row of run.idle) {
    add("idle anon MiB", "minimal", row.minute, row.memory.anon / MiB);
  }

  for (const row of run.capacity) {
    add(
      "apps loaded under 1 GiB (5000 is the cap)",
      row.profile,
      0,
      row.loaded,
    );
    stops.push({
      experiment: "1 GiB",
      profile: row.profile,
      arch: run.meta.arch,
      target: run.target,
      loaded: row.loaded,
      reason: row.stopped + (row.failure ? " (" + row.failure + ")" : ""),
      log: row.log.find((line) => /fatal/i.test(line)) ?? "",
    });
  }

  for (const row of run.redeploy) {
    add("redeploy anon MiB", "minimal", row.releases, row.memory.anon / MiB);
  }

  if (run.traffic && "errors" in run.traffic) {
    const { errors, requests, restarts, oomKills, latencyMs } = run.traffic;
    add("traffic error %", "minimal", 0, 100 * errors / requests);
    add("traffic restarts", "minimal", 0, restarts);
    add(
      "traffic seconds with no successful request",
      "minimal",
      0,
      run.traffic.timeline.filter((second) => second.ok === 0).length,
    );
    add("traffic OOM kills", "minimal", 0, oomKills);
    if (latencyMs.p50 !== null) {
      add("traffic p50 ms", "minimal", 0, latencyMs.p50);
    }
    if (latencyMs.p99 !== null) {
      add("traffic p99 ms", "minimal", 0, latencyMs.p99);
    }
  }
}

const series = [
  ...Map.groupBy(
    points,
    (p) => JSON.stringify([p.metric, p.profile, p.arch, p.x, p.target]),
  ).values(),
].flatMap((group) => {
  const first = group[0];

  return first
    ? [{ ...first, value: undefined, ...spread(group.map((p) => p.value)) }]
    : [];
});

const targets = [...new Set(series.map((row) => row.target))].sort();

function format(value: number): string {
  return Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(2);
}

function cell(row: Spread | undefined): string {
  if (!row) return "–";

  return `${format(row.median)} (${format(row.min)}–${
    format(row.max)
  }, n=${row.n})`;
}

const sections = [...Map.groupBy(series, (row) => row.metric)].map(
  ([metric, rows]) => {
    const lines = [
      ...Map.groupBy(
        rows,
        (row) => JSON.stringify([row.profile, row.arch, row.x]),
      ).values(),
    ]
      .toSorted((a, b) =>
        (a[0]?.profile ?? "").localeCompare(b[0]?.profile ?? "") ||
        (a[0]?.arch ?? "").localeCompare(b[0]?.arch ?? "") ||
        (a[0]?.x ?? 0) - (b[0]?.x ?? 0)
      )
      .map((group) =>
        `| ${group[0]?.profile} | ${group[0]?.arch} | ${group[0]?.x} | ` +
        targets.map((t) => cell(group.find((row) => row.target === t)))
          .join(" | ") +
        " |"
      );

    return `## ${metric}\n\n| profile | arch | x | ${targets.join(" | ")} |\n` +
      `|---|---|---|${targets.map(() => "---|").join("")}\n${lines.join("\n")}`;
  },
);

const stopped = [
  ...Map.groupBy(
    stops,
    (s) => JSON.stringify([s.experiment, s.profile, s.arch, s.target]),
  ).values(),
].map((group) => {
  const count = spread(group.map((s) => s.loaded));
  const reasons = [...new Set(group.map((s) => s.reason))].join(", ");
  const log = group.find((s) => s.log)?.log.replaceAll("|", "/") ?? "";

  return `| ${group[0]?.experiment} | ${group[0]?.profile} | ${
    group[0]?.arch
  } | ` +
    `${group[0]?.target} | ${cell(count)} | ${reasons} | ${log} |`;
}).toSorted();
sections.push(
  "## Where loading stopped\n\n" +
    "| experiment | profile | arch | target | apps | reasons | first fatal log line |\n" +
    "|---|---|---|---|---|---|---|\n" + stopped.join("\n"),
);

const incomplete = runs.filter((run) => run.status !== "completed").length;
const header =
  `# Pilot tables\n\nGenerated by \`benchmarks/analyze.ts\` from ` +
  `${runs.length} raw results (${incomplete} not completed). Cells are ` +
  `median (min–max, runs).\n`;

await writeFile(
  join(directory, "summary.md"),
  header + "\n" + sections.join("\n\n") + "\n",
);
await writeFile(
  "benchmarks/chart-data.json",
  JSON.stringify(
    {
      stage: "pilot",
      source: basename(directory),
      commits: [...new Set(runs.map((run) => run.meta.commit))],
      series,
    },
    null,
    2,
  ) + "\n",
);
console.log(`${runs.length} results, ${series.length} series`);
