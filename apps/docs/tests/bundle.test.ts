import { readFile } from "node:fs/promises";
import { describe, expect } from "vitest";
import * as v from "valibot";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { it as base } from "../../../tests/gateway/support/fixtures/integration.ts";
import { repository } from "./pages.ts";

// The built site, deployed like any other application.
const it = base.extend<{ host: string }>({
  host: async ({ gateway }, use) => {
    const bundle = await readFile(repository + "dist/worker.js", "utf8");
    const route = v.parse(routeManifest, {
      schemaVersion: 1,
      applicationId: "docs",
      hostname: "docs.apps.example.com",
      releaseId: "release-1",
      artifactHash: await gateway.storeBundle(bundle),
      compatibilityDate: "2026-12-16",
      compatibilityFlags: [],
      revision: 1,
    });

    const validation = await gateway.validate(route);
    expect(validation.status).toBe(200);
    await gateway.publish(route);

    await use(route.hostname);
  },
});

describe("the documentation bundle in workerd", () => {
  it.for(
    [
      ["/", "Deploy small software."],
      ["/reference/cli/", "ruli app token rotate"],
      ["/manifesto/", "Prove every claim."],
      ["/llms.txt", "## Pages"],
      ["/reference/cli.md", "# ruli CLI"],
      ["/pagefind/pagefind-entry.json", '"page_count"'],
      ["/apple-touch-icon.png", "PNG"],
    ] as const,
  )("serves %s", async ([path, text], { gateway, host }) => {
    // Arrange, Act
    const response = await gateway.send(host, path);

    // Assert
    expect(response.status).toBe(200);
    expect(response.text).toContain(text);
  });

  it.for([
    "/og/home.jpg",
    "/og/tutorials.jpg",
    "/og/agent.jpg",
    "/og/manifesto.jpg",
  ])(
    "serves the social card %s",
    async (path, { gateway, host }) => {
      // Arrange, Act
      const response = await gateway.send(host, path);

      // Assert
      expect(response.status).toBe(200);
    },
  );

  it("answers 404 for a missing page", async ({ gateway, host }) => {
    // Arrange, Act
    const response = await gateway.send(host, "/missing/");

    // Assert
    expect(response.status).toBe(404);
  });
});
