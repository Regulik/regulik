import { maxBundleBytes } from "../../../../../../packages/contracts/bundle.ts";
import type { ArtifactFailure } from "../../../../../../packages/contracts/gateway.ts";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Fetcher, WorkerCode } from "./bindings.ts";
import { unavailable } from "./failure.ts";

export type CodeResult =
  | { kind: "ready"; source: WorkerCode }
  | { kind: ArtifactFailure };

export class ArtifactStore {
  readonly #artifacts: Fetcher;

  constructor(artifacts: Fetcher) {
    this.#artifacts = artifacts;
  }

  // Returns code only for bytes that match the digest in the manifest.
  async load(route: RouteManifest): Promise<CodeResult> {
    const { artifactHash, compatibilityDate, compatibilityFlags } = route;
    const response = await this.#artifacts.fetch(
      new Request("https://artifacts/sha256/" + artifactHash + ".js"),
    ).catch(unavailable);

    if (response === "unavailable" || !response.ok || !response.body) {
      return { kind: "artifact-unavailable" };
    }

    const buffer = new Uint8Array(maxBundleBytes);
    const reader = response.body.getReader();
    let size = 0;

    while (true) {
      const chunk = await reader.read().catch(() => null);
      if (!chunk) return { kind: "artifact-unavailable" };
      if (chunk.done) break;

      if (size + chunk.value.length > buffer.length) {
        await reader.cancel().catch(() => undefined);
        return { kind: "artifact-too-large" };
      }

      buffer.set(chunk.value, size);
      size += chunk.value.length;
    }

    const bytes = buffer.subarray(0, size);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

    if (
      !size ||
      Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !==
        artifactHash
    ) return { kind: "invalid-artifact" };

    const decoder = new TextDecoder("utf-8", { fatal: true });
    let source: string;

    try {
      source = decoder.decode(bytes);
    } catch {
      return { kind: "invalid-artifact" };
    }

    return {
      kind: "ready",
      source: {
        compatibilityDate,
        compatibilityFlags,
        globalOutbound: null,
        mainModule: "worker.js",
        modules: { "worker.js": source },
      },
    };
  }
}
