import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as v from "valibot";
import {
  type RouteManifest,
  routeManifest,
} from "../../../packages/contracts/route-manifest.ts";

export const bundle = readFileSync(
  new URL("./application.js", import.meta.url),
  "utf8",
);

export function manifest(
  overrides: Partial<v.InferInput<typeof routeManifest>> = {},
): RouteManifest {
  return v.parse(routeManifest, {
    schemaVersion: 1,
    applicationId: "app_1",
    releaseId: "rel_1",
    hostname: "one.apps.example.com",
    artifactHash: createHash("sha256").update(bundle).digest("hex"),
    compatibilityDate: "2026-12-01",
    compatibilityFlags: [],
    revision: 1,
    ...overrides,
  });
}
