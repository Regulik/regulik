import { expect } from "vitest";
import * as v from "valibot";
import { createArtifactService } from "../../../apps/control/src/composition.ts";
import { createArtifact } from "../../../apps/control/src/artifacts/service/artifact.ts";
import { GatewayValidator } from "../../../apps/control/src/releases/infra/gateway/validator.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { it } from "../../gateway/support/fixtures/integration.ts";

function worker(health: string): string {
  return `export default { async fetch() { ${health} } }`;
}

it.for([
  {
    bundle: "a healthy worker",
    source: worker("return new Response('ok')"),
    outcome: { kind: "passed" },
  },
  {
    bundle: "invalid JavaScript",
    source: "export default {",
    outcome: {
      kind: "rejected",
      reason: "bundle_rejected",
      detail: expect.stringContaining("SyntaxError"),
    },
  },
  {
    bundle: "a failing health check",
    source: worker("return new Response('no', { status: 500 })"),
    outcome: {
      kind: "rejected",
      reason: "health_check_failed",
      detail: "HTTP 500",
    },
  },
  {
    bundle: "a health check that throws",
    source: worker("throw new Error('boom')"),
    outcome: {
      kind: "rejected",
      reason: "health_check_failed",
      detail: "Error: boom",
    },
  },
  {
    bundle: "a health check with a TypeError",
    source: worker("return null.response"),
    outcome: {
      kind: "rejected",
      reason: "health_check_failed",
      detail: expect.stringContaining("TypeError"),
    },
  },
  {
    bundle: "a health check that never responds",
    source: worker("await new Promise(() => {})"),
    outcome: {
      kind: "rejected",
      reason: "health_check_failed",
      detail: expect.stringContaining("hung"),
    },
  },
  {
    bundle: "a module that throws on startup",
    source: "throw new Error('boot'); export default {}",
    outcome: {
      kind: "rejected",
      reason: "bundle_rejected",
      detail: expect.stringContaining("boot"),
    },
  },
])(
  "Gateway validation of $bundle stored by Control",
  async ({ source, outcome }, { gateway, directories }) => {
    // Arrange
    const db = openDatabase(":memory:");
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    const artifact = createArtifact(new TextEncoder().encode(source));
    await createArtifactService(db, directories.artifacts).save(artifact);
    const candidate = v.parse(routeManifest, {
      schemaVersion: 1,
      applicationId: "app_demo",
      hostname: "demo.apps.example.com",
      releaseId: "rel_demo",
      artifactHash: artifact.hash,
      compatibilityDate: "2026-12-01",
      compatibilityFlags: [],
      revision: 1,
    });
    const validator = new GatewayValidator(gateway.internalUrl);

    // Act
    const result = await validator.validate(candidate);

    // Assert
    expect(result).toEqual(outcome);
  },
);
