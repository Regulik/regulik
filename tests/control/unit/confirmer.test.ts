import { expect, test } from "vitest";
import { readConfirmation } from "../../../apps/control/src/deployments/infra/gateway/confirmer.ts";
import { gatewayErrors } from "../../../packages/contracts/gateway-error.ts";

test("a failed health check returns an unhealthy verdict with its detail", () => {
  // Arrange
  const answer = {
    kind: "refused",
    code: gatewayErrors.unhealthy.code,
    detail: "HTTP 500",
  } as const;

  // Act
  const confirmation = readConfirmation(answer);

  // Assert
  expect(confirmation).toEqual({
    kind: "unhealthy",
    detail: "HTTP 500",
  });
});

test("a failed health check without detail returns an unhealthy verdict", () => {
  // Arrange
  const answer = {
    kind: "refused",
    code: gatewayErrors.unhealthy.code,
    detail: undefined,
  } as const;

  // Act
  const confirmation = readConfirmation(answer);

  // Assert
  expect(confirmation).toEqual({
    kind: "unhealthy",
    detail: undefined,
  });
});

test("another gateway refusal stays unconfirmed", () => {
  // Arrange
  const answer = {
    kind: "refused",
    code: gatewayErrors.conflict.code,
    detail: "revision mismatch",
  } as const;

  // Act
  const confirmation = readConfirmation(answer);

  // Assert
  expect(confirmation).toEqual({
    kind: "unconfirmed",
    detail: "Gateway refused: " + gatewayErrors.conflict.code,
    unreachable: false,
  });
});
