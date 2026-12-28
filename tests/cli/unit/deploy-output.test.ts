import { expect, test } from "vitest";
import {
  reportBundleFailure,
  tokenDeployFailure,
} from "../../../apps/cli/src/commands/infra/cli/deploy-output.ts";
import type { Output } from "../../../apps/cli/src/commands/infra/cli/output.ts";
import type { BundleFailure } from "../../../apps/cli/src/deployments/service/bundle.ts";

const terminal = { columns: 80, color: false };

function recordingOutput() {
  const failures: {
    message: string;
    example: string | undefined;
    detail: string | undefined;
  }[] = [];
  const output: Output = {
    print() {
      throw new Error("Unexpected print call");
    },
    fail(message, example, detail) {
      failures.push({ message, example, detail });
    },
    reportResponse() {
      throw new Error("Unexpected HTTP response reporting");
    },
  };

  return { output, failures };
}

test("bundle path control characters are replaced before reaching error detail", () => {
  // Arrange
  const failure: BundleFailure = {
    error: "not_found",
    path: "./worker\n.js\x1b",
  };
  const recorder = recordingOutput();

  // Act
  reportBundleFailure(
    recorder.output,
    failure,
    { create: true },
    "blog",
  );

  // Assert
  expect(recorder.failures).toEqual([
    {
      message: "Worker file not found. Build it or specify a different path.",
      example: "ruli deploy blog ./path/to/worker.js --create",
      detail: "./worker?.js?",
    },
  ]);
});

test("oversized bundle error shows the byte limit and target command", () => {
  // Arrange
  const failure: BundleFailure = {
    error: "too_large",
    path: "./dist/worker.js",
  };
  const recorder = recordingOutput();

  // Act
  reportBundleFailure(recorder.output, failure, {}, "blog");

  // Assert
  expect(recorder.failures).toEqual([
    {
      message: "Worker file exceeds the limit of 1000000 bytes.",
      example: "ruli deploy blog ./path/to/worker.js",
      detail: "./dist/worker.js",
    },
  ]);
});

test("missing Git root omits file detail", () => {
  // Arrange
  const failure: BundleFailure = { error: "missing_root" };
  const recorder = recordingOutput();

  // Act
  reportBundleFailure(
    recorder.output,
    failure,
    { create: false },
  );

  // Assert
  expect(recorder.failures).toEqual([
    {
      message: "Cannot locate the Git root. Specify a worker file.",
      example: "ruli deploy ./path/to/worker.js",
      detail: undefined,
    },
  ]);
});

test("token deploy 401 explains which environment variables to check", () => {
  // Arrange
  const error = { code: "UNAUTHORIZED" };

  // Act
  const output = tokenDeployFailure(error, 401, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ✗ Check TINY_CLOUD_DEPLOY_TOKEN and TINY_CLOUD_URL.
    UNAUTHORIZED`,
  );
});

test("non-401 token deploy failure delegates to the shared control error text", () => {
  // Arrange
  const error = { code: "INVALID_BUNDLE" };

  // Act
  const output = tokenDeployFailure(error, 422, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ✗ The deployment bundle must not be empty.
    INVALID_BUNDLE`,
  );
});
