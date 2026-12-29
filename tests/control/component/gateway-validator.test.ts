import * as v from "valibot";
import { expect, test, vi } from "vitest";
import { GatewayValidator } from "../../../apps/control/src/releases/infra/gateway/validator.ts";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { manifest } from "../../support/fixtures/route-manifest.ts";

test("an unreachable Gateway yields no verdict with its reason", async () => {
  // Arrange
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  using _restore = { [Symbol.dispose]: () => log.mockRestore() };
  const validator = new GatewayValidator("http://127.0.0.1:1");
  const candidate = v.parse(routeManifest, manifest());

  // Act
  const outcome = await validator.validate(candidate);

  // Assert
  expect(outcome).toEqual({
    kind: "unavailable",
    detail: expect.stringContaining("Gateway did not respond. TypeError"),
  });
  expect(log).toHaveBeenCalledOnce();
});
