import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { build } from "esbuild";
import { type Directories, hostname } from "./apps.ts";
import { startUnit } from "./cgroup.ts";
import { get, type Reply } from "./http.ts";

export const targetNames = [
  "regulik",
  "regulik-lru-prototype",
  "node-per-app",
  "node-single",
] as const;
export type TargetName = typeof targetNames[number];

export const lruCapacity = 50;
const publicPort = 18080;

export interface Target {
  // One process serves every app, so it starts once and can restart on its own.
  readonly shared: boolean;
  start(restart: "no" | "always"): Promise<void>;
  // Makes a published app able to serve and sends its first request.
  load(index: number, artifact: string, expected: string): Promise<Reply>;
  request(index: number, expected: string): Promise<Reply>;
  redeploy(index: number, artifact: string, expected: string): Promise<Reply>;
}

export const sharedUnit = "rb-server.service";

function connects(port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.destroy();
      done(true);
    });
    socket.on("error", () => done(false));
  });
}

async function ready(port: number): Promise<boolean> {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    if (await connects(port)) return true;

    await sleep(10);
  }

  return false;
}

function workerdBinary(): string {
  const arch = process.arch === "arm64" ? "linux-arm64" : "linux-64";

  return resolve(`node_modules/@cloudflare/workerd-${arch}/bin/workerd`);
}

class SharedServer implements Target {
  readonly shared = true;
  readonly #command: string[];

  constructor(command: string[]) {
    this.#command = command;
  }

  async start(restart: "no" | "always"): Promise<void> {
    startUnit(sharedUnit, this.#command, restart);
    if (!await ready(publicPort)) throw new Error("Server did not listen");
  }

  load(index: number, _artifact: string, expected: string): Promise<Reply> {
    return this.request(index, expected);
  }

  request(index: number, expected: string): Promise<Reply> {
    return get(publicPort, hostname(index), expected);
  }

  redeploy(index: number, _artifact: string, expected: string) {
    // Publication already happened; the next request picks up the release.
    return this.request(index, expected);
  }
}

class NodePerApp implements Target {
  readonly shared = false;

  start(): Promise<void> {
    return Promise.resolve();
  }

  async load(index: number, artifact: string, expected: string) {
    const port = 20000 + index;
    startUnit(`rb-app${index}.service`, [
      process.execPath,
      resolve("benchmarks/harness/servers/serve.mjs"),
      artifact,
      String(port),
    ], "no");

    if (!await ready(port)) return { ok: false, ms: 15_000 };

    return this.request(index, expected);
  }

  request(index: number, expected: string): Promise<Reply> {
    return get(20000 + index, hostname(index), expected);
  }

  async redeploy(index: number, artifact: string, expected: string) {
    execFileSync("systemctl", ["stop", `rb-app${index}.service`]);

    return await this.load(index, artifact, expected);
  }
}

// The Gateway exactly as built, or with the prototype swapped in.
async function gatewayConfig(root: string, prototype: boolean) {
  const directory = join(root, prototype ? "gateway-lru" : "gateway");
  await mkdir(join(directory, "dist"), { recursive: true });
  await cp("apps/gateway/dist", join(directory, "dist"), { recursive: true });

  if (prototype) {
    await build({
      entryPoints: ["apps/gateway/src/main.ts"],
      bundle: true,
      format: "esm",
      outfile: join(directory, "dist/main.js"),
      external: ["zod-to-json-schema", "zod", "@valibot/to-json-schema"],
      define: { LRU_CAPACITY: String(lruCapacity) },
      plugins: [{
        name: "lru-prototype",
        setup(builder) {
          builder.onResolve({ filter: /release-workers\.ts$/ }, () => ({
            path: resolve("benchmarks/harness/prototype/release-workers.ts"),
          }));
        },
      }],
    });
  }

  const config = join(directory, "config.capnp");
  await writeFile(config, await readFile("apps/gateway/config.capnp"));

  return config;
}

export async function createTarget(
  name: TargetName,
  root: string,
  { routes, artifacts }: Directories,
): Promise<Target> {
  if (name === "node-per-app") return new NodePerApp();

  if (name === "node-single") {
    return new SharedServer([
      process.execPath,
      resolve("benchmarks/harness/servers/serve-all.mjs"),
      routes,
      artifacts,
      String(publicPort),
    ]);
  }

  const config = await gatewayConfig(root, name === "regulik-lru-prototype");

  return new SharedServer([
    workerdBinary(),
    "serve",
    "--experimental",
    config,
    "-s",
    "public=127.0.0.1:" + publicPort,
    "-s",
    "internal=127.0.0.1:18081",
    "-d",
    "routes=" + routes,
    "-d",
    "artifacts=" + artifacts,
  ]);
}
