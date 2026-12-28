import * as v from "valibot";
import { expect, test } from "vitest";
import { authSecret } from "../../../apps/control/src/operator/domain/auth.ts";

test("an auth secret of at least 32 characters is accepted", () => {
  // Arrange
  const secret = "a-long-local-test-secret-for-bootstrap-12345678";

  // Act
  const result = v.safeParse(authSecret, secret);

  // Assert
  expect(result.success).toBe(true);
  expect(result.output).toBe(secret);
});

test("an auth secret shorter than 32 characters is rejected", () => {
  // Arrange
  const secret = "short-secret";

  // Act
  const result = v.safeParse(authSecret, secret);

  // Assert
  expect(result.success).toBe(false);
});
