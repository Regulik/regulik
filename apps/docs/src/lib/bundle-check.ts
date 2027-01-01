// Pure logic of the bundle and manifest examples, on top of the server schemas.
import * as v from "valibot";
import { maxBundleBytes } from "../../../../packages/contracts/bundle.ts";
import {
  latestCompatibilityDate,
  routeManifest,
} from "../../../../packages/contracts/route-manifest.ts";

export interface BundleReport {
  size: number;
  hash: string;
  problems: string[];
}

export async function inspectBundle(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<BundleReport> {
  const problems: string[] = [];
  if (!bytes.length) problems.push("The file is empty.");
  if (bytes.length > maxBundleBytes) {
    problems.push(`The file is larger than ${maxBundleBytes} bytes.`);
  }

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    problems.push("The file is not valid UTF-8.");
  }

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return { size: bytes.length, hash, problems };
}

export function sampleManifest(artifactHash: string): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      applicationId: "demo-app",
      hostname: "demo.apps.example.com",
      releaseId: "release-1",
      artifactHash,
      compatibilityDate: latestCompatibilityDate,
      compatibilityFlags: [],
      revision: 1,
    },
    null,
    2,
  );
}

export function checkManifest(text: string): string[] {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return ["Not valid JSON."];
  }

  const result = v.safeParse(routeManifest, value);
  if (result.success) return [];

  return result.issues.map((issue) =>
    (v.getDotPath(issue) ?? "manifest") + ": " + issue.message
  );
}
