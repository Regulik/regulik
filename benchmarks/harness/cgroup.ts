import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// All measured processes live in this slice; the load generator does not.
export const slice = "regbench.slice";
const path = "/sys/fs/cgroup/" + slice;

function systemctl(...args: string[]): string {
  return execFileSync("systemctl", args, { encoding: "utf8" }).trim();
}

export interface Limits {
  readonly memoryMax: number | null;
  readonly cpus: string;
}

export function limit({ memoryMax, cpus }: Limits): void {
  systemctl(
    "set-property",
    "--runtime",
    slice,
    "MemoryMax=" + (memoryMax ?? "infinity"),
    "MemorySwapMax=0",
    "AllowedCPUs=" + cpus,
  );
}

export function startUnit(
  name: string,
  command: string[],
  restart: "no" | "always",
): void {
  execFileSync("systemd-run", [
    "--quiet",
    "--unit=" + name,
    "--slice=" + slice,
    "--property=Restart=" + restart,
    "--property=RestartSec=3",
    "--property=StandardOutput=null",
    "--property=StandardError=journal",
    ...command,
  ]);
}

// Keeps the slice, and so its counters, alive between targets.
export function anchor(): void {
  attempt("stop", "rbanchor.service");
  attempt("reset-failed", "rbanchor.service");
  startUnit("rbanchor", ["/usr/bin/sleep", "infinity"], "no");
}

function attempt(...args: string[]): void {
  try {
    systemctl(...args);
  } catch {
    // Nothing matched or nothing had failed.
  }
}

export function stopUnits(): void {
  attempt("stop", "rb-*");
  attempt("reset-failed", "rb-*");
}

export function restarts(unit: string): number {
  return Number(systemctl("show", "-p", "NRestarts", "--value", unit));
}

// The lines of a unit's log that say why it died.
export function fatalLog(unit: string, since: Date): string[] {
  const log = execFileSync("journalctl", [
    "--unit=" + unit,
    "--since=@" + Math.floor(since.getTime() / 1000),
    "--output=cat",
    "--no-pager",
  ], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

  return log.split("\n")
    .filter((line) => /fatal|out of memory|oom|Aborted|signal #/i.test(line))
    .slice(0, 10)
    .map((line) => line.slice(0, 300));
}

export function dropCaches(): void {
  execFileSync("sync");
  writeFileSync("/proc/sys/vm/drop_caches", "3");
}

function fields(file: string): Record<string, number> {
  return Object.fromEntries(
    readFileSync(file, "utf8").trim().split("\n").map((line) => {
      const [key, value] = line.split(/\s+/);

      return [key, Number(value)];
    }),
  );
}

function processes(directory: string): number[] {
  try {
    const own = readFileSync(directory + "/cgroup.procs", "utf8")
      .split("\n").filter(Boolean).map(Number);

    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .reduce(
        (all, entry) => all.concat(processes(directory + "/" + entry.name)),
        own,
      );
  } catch (error) {
    // A unit can exit between being listed and being read.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];

    throw error;
  }
}

function pss(pid: number): number {
  try {
    const rollup = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8");

    return Number(/^Pss:\s+(\d+)/m.exec(rollup)?.[1] ?? 0) * 1024;
  } catch {
    return 0; // The process exited while being read.
  }
}

export interface Sample {
  readonly current: number;
  readonly anon: number;
  readonly file: number;
  readonly kernel: number;
  readonly pss: number;
  readonly processes: number;
  readonly cpuUsec: number;
  readonly oom: number;
  readonly oomKill: number;
}

export function sample(): Sample {
  const stat = fields(path + "/memory.stat");
  const events = fields(path + "/memory.events");
  const pids = processes(path);

  return {
    current: Number(readFileSync(path + "/memory.current", "utf8")),
    anon: stat.anon ?? 0,
    file: stat.file ?? 0,
    kernel: stat.kernel ?? 0,
    pss: pids.reduce((sum, pid) => sum + pss(pid), 0),
    processes: pids.length,
    cpuUsec: fields(path + "/cpu.stat").usage_usec ?? 0,
    oom: events.oom ?? 0,
    oomKill: events.oom_kill ?? 0,
  };
}

export function availableMemory(): number {
  const text = readFileSync("/proc/meminfo", "utf8");

  return Number(/^MemAvailable:\s+(\d+)/m.exec(text)?.[1] ?? 0) * 1024;
}
