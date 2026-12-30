import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parse } from "yaml";

test("the composite action passes credentials only to the deploy step", () => {
  // Arrange
  const source = readFileSync("deploy/action.yml", "utf8");

  // Act
  const action = parse(source);

  // Assert
  expect(action.inputs).toEqual({
    url: { required: true, description: expect.any(String) },
    token: { required: true, description: expect.any(String) },
  });
  expect(action.runs.using).toBe("composite");
  expect(action.runs.steps).toEqual([
    expect.objectContaining({
      id: "install",
      shell: "bash",
      run: expect.any(String),
    }),
    expect.objectContaining({
      shell: "bash",
      env: {
        RULI_BINARY: "${{ steps.install.outputs.binary }}",
        REGULIK_URL: "${{ inputs.url }}",
        REGULIK_DEPLOY_TOKEN: "${{ inputs.token }}",
      },
      run: expect.stringContaining("deploy.ts"),
    }),
  ]);
  expect(JSON.stringify(action.runs.steps[0])).not.toContain("inputs.");
  expect(action.runs.steps[1].run).not.toContain("inputs.token");
});
