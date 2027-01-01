import { describe, expect } from "vitest";
import * as v from "valibot";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { it } from "../../../tests/gateway/support/fixtures/integration.ts";
import { codeBlocks, source } from "./pages.ts";

const docs = "apps/docs/src/content/docs/";

// The examples readers copy, taken from the pages themselves.
const examples = [
  ["tutorials/first-app.md", "Hello from demo.apps.example.com\n"],
  ["reference/app-contract.mdx", "OK"],
] as const;

describe("documented applications run in workerd", () => {
  it.for(examples)(
    "%s passes validation and answers",
    async ([page, body], { gateway }) => {
      // Arrange
      const [code = ""] = codeBlocks(source(docs + page), "js");
      const route = v.parse(routeManifest, {
        schemaVersion: 1,
        applicationId: "docs-example",
        hostname: "demo.apps.example.com",
        releaseId: "release-1",
        artifactHash: await gateway.storeBundle(code),
        compatibilityDate: "2026-12-16",
        compatibilityFlags: [],
        revision: 1,
      });

      // Act
      const validation = await gateway.validate(route);
      await gateway.publish(route);
      const response = await gateway.send(route.hostname);

      // Assert
      expect(validation.status).toBe(200);
      expect(response).toEqual({ status: 200, text: body });
    },
  );
});
