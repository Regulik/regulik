import { expect, test } from "vitest";
import { recoverPublications } from "../../../apps/control/src/deployments/infra/recovery.ts";

const immediately = { retries: 4, minTimeout: 0 };

function publication(unreachableAttempts: number) {
  const attempts: number[] = [];

  return {
    attempts,
    recover() {
      attempts.push(attempts.length + 1);
      return Promise.resolve({
        gatewayUnreachable: attempts.length <= unreachableAttempts,
      });
    },
  };
}

test("recovery repeats until the Gateway answers", async () => {
  // Arrange
  const pending = publication(2);

  // Act
  await recoverPublications(pending, immediately);

  // Assert
  expect(pending.attempts).toHaveLength(3);
});

test("recovery gives up after five attempts", async () => {
  // Arrange
  const pending = publication(Infinity);

  // Act
  const recovery = recoverPublications(pending, immediately);

  // Assert
  await expect(recovery).rejects.toThrow("Gateway did not respond");
  expect(pending.attempts).toHaveLength(5);
});
