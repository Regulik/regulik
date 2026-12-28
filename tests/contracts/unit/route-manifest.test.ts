import { expect, it } from "vitest";
import * as v from "valibot";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { manifest } from "../../support/fixtures/route-manifest.ts";

it.each([
  { revision: 0 },
  { schemaVersion: 2 },
  { compatibilityDate: "2026-02-30" },
  { compatibilityFlags: ["nodejs_compat"] },
  { artifactHash: "../../a" },
  { hostname: "*.apps.example.com" },
  { hostname: "localhost" },
  { hostname: "app.example.com." },
  { hostname: "app..example.com" },
  { hostname: "bad_name.example.com" },
  { hostname: "a".repeat(64) + ".example.com" },
  { hostname: "app.123" },
  { hostname: "127.1" },
  { hostname: "127.0.0.1" },
  { hostname: "app.0xff" },
  { hostname: "app.09" },
  { hostname: "app.xn--a" },
])("rejects invalid manifest %j", (patch) => {
  // Arrange
  const input = { ...manifest(), ...patch };

  // Act
  const result = v.safeParse(routeManifest, input);

  // Assert
  expect(result.success).toBe(false);
});

it.each([
  { length: 250, accepted: true },
  { length: 251, accepted: false },
  { length: 253, accepted: false },
])(
  "checks the route filename limit for a $length-byte hostname",
  ({ length, accepted }) => {
    // Arrange
    const prefix = ("a".repeat(63) + ".").repeat(3);
    const hostname = prefix + "b".repeat(length - prefix.length);
    const input = { ...manifest(), hostname };

    // Act
    const result = v.safeParse(routeManifest, input);

    // Assert
    expect(result.success).toBe(accepted);
  },
);
