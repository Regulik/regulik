import { execFileSync } from "node:child_process";
import { expect } from "vitest";
import { it } from "../support/fixtures/integration.ts";

function sample(pid: number) {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid=,rss=,time="], {
    encoding: "utf8",
  }).trim().split("\n").map((line) => line.trim().split(/\s+/));

  const worker = rows.find((row) => Number(row[0]) === pid);
  if (!worker) throw new Error("workerd exited");

  return {
    rssKiB: Number(worker[2]),
    cpuTime: worker[3],
    children: rows.filter((row) => Number(row[1]) === pid).length,
  };
}

it.for([0, 1, 10, 100])(
  "measures workerd with %i applications and checks for child processes",
  { timeout: 30000 },
  async (count, { gateway }) => {
    // Arrange
    const hosts: string[] = [];

    for (let i = 0; i < count; i++) {
      const route = await gateway.candidate("app" + i, "v1");
      await gateway.publish(route);
      hosts.push(route.hostname);
    }

    async function run() {
      const start = performance.now();

      for (const host of hosts) {
        const reply = await gateway.send(host);
        if (reply.text !== "v1") throw new Error("Request failed for " + host);
      }

      return hosts.length ? (performance.now() - start) / hosts.length : null;
    }

    // Act
    const coldMeanMs = await run();
    const warmMeanMs = await run();
    const metrics = sample(gateway.pid);

    // Assert
    console.log({ count, coldMeanMs, warmMeanMs, ...metrics });

    expect(metrics.children).toBe(0);
    expect(metrics.rssKiB).toBeGreaterThan(0);
  },
);
