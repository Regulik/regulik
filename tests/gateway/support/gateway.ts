import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { request } from "node:http";
import type { Directories } from "./fixtures/directories.ts";
import { join } from "node:path";
import { createInterface } from "node:readline";
import * as v from "valibot";
import {
  type RouteManifest,
  routeManifest,
} from "../../../packages/contracts/route-manifest.ts";

interface Reply {
  status: number | undefined;
  text: string;
}

const listenerEvent = v.object({
  socket: v.string(),
  port: v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(65535)),
});

export interface Gateway extends AsyncDisposable {
  pid: number;
  internalUrl: string;
  send(
    host: string,
    path?: string,
    payload?: unknown,
    body?: string,
  ): Promise<Reply>;
  storeBundle(source: string): Promise<string>;
  candidate(
    name: string,
    version: string,
    health?: string,
  ): Promise<RouteManifest>;
  publish(route: RouteManifest): Promise<void>;
  writeRoute(host: string, contents: string): Promise<void>;
  validate(value: unknown): Promise<Reply>;
  confirm(value: unknown): Promise<Reply>;
}

export async function startGateway(
  { routes, artifacts }: Directories,
): Promise<Gateway> {
  const ports = new Map<string, number>();

  const runtime = spawn("node_modules/.bin/workerd", [
    "serve",
    "--experimental",
    "apps/gateway/config.capnp",
    "--control-fd=1",
    "-s",
    "public=127.0.0.1:0",
    "-s",
    "internal=127.0.0.1:0",
    "-d",
    "routes=" + routes,
    "-d",
    "artifacts=" + artifacts,
  ], { stdio: ["ignore", "pipe", "inherit"] });

  const closed = new Promise<void>((resolve) =>
    runtime.once("close", () => resolve())
  );
  async function dispose() {
    runtime.kill();
    await closed;
  }

  try {
    const ready = async () => {
      for await (const line of createInterface({ input: runtime.stdout })) {
        const data: unknown = JSON.parse(line);
        const event = v.parse(listenerEvent, data);
        ports.set(event.socket, event.port);
        if (ports.size === 2) return;
      }

      throw new Error("workerd failed to listen");
    };

    await Promise.race([
      ready(),
      new Promise<never>((_, reject) => runtime.once("error", reject)),
    ]);

    if (!runtime.pid) throw new Error("Missing pid");

    return {
      pid: runtime.pid,
      internalUrl: "http://127.0.0.1:" + ports.get("internal"),
      send,
      candidate,
      storeBundle,
      publish,
      writeRoute,
      validate,
      confirm,
      [Symbol.asyncDispose]: dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }

  function send(host: string, path?: string, payload?: unknown, body?: string) {
    const internal = payload !== undefined;

    return new Promise<Reply>(
      (resolve, reject) => {
        const socket = internal ? "internal" : "public";
        const port = ports.get(socket);

        if (port === undefined) {
          reject(new Error(`Missing ${socket} listener port`));
          return;
        }

        const req = request({
          hostname: "127.0.0.1",
          port,
          path: path ?? "/",
          method: internal || body ? "POST" : "GET",
          headers: { host, "x-regulik-secret": "secret", "x-client": "ok" },
        }, (res) => {
          let text = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => text += chunk);
          res.on("end", () => resolve({ status: res.statusCode, text }));
        });

        req.on("error", reject);
        req.end(internal ? JSON.stringify(payload) : body);
      },
    );
  }

  async function storeBundle(source: string) {
    const artifactHash = createHash("sha256").update(source).digest("hex");
    await writeFile(join(artifacts, "sha256", artifactHash + ".js"), source);

    return artifactHash;
  }

  async function candidate(
    name: string,
    version: string,
    health = "return new Response('ok')",
  ) {
    const source = `let count=0;
 export default {async fetch(req,env){
 const url=new URL(req.url);
 count++;
 if(url.pathname==='/_platform/health'){${health}}
 if(url.pathname==='/isolation'){
 return Response.json(Object.keys(env))
 }
 if(url.pathname==="/outbound"){try{await fetch("http://127.0.0.1:${
      ports.get("internal")
    }/_internal/health");return new Response("connected")}catch{return new Response("blocked")}}
 if(url.pathname==="/")return new Response("${version}");
 return Response.json(["${version}",count,req.method,url.pathname+url.search,req.headers.get("x-client"),req.headers.get("x-regulik-secret"),await req.text()],{status:201});
 }}`;

    const artifactHash = await storeBundle(source);

    return v.parse(routeManifest, {
      schemaVersion: 1,
      applicationId: "app_" + name,
      releaseId: "rel_" + version,
      hostname: name + ".apps.example.com",
      artifactHash,
      compatibilityDate: "2026-12-01",
      compatibilityFlags: [],
      revision: 1,
    });
  }

  function publish(route: RouteManifest) {
    return writeRoute(route.hostname, JSON.stringify(route));
  }

  async function writeRoute(host: string, contents: string) {
    await writeFile(
      join(routes, host + ".json"),
      contents,
    );
  }

  function validate(value: unknown) {
    return send("localhost", "/_internal/validate", value);
  }

  function confirm(value: unknown) {
    return send("localhost", "/_internal/confirm", value);
  }
}
