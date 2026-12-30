import { strict as assert } from "node:assert";
import { Progress } from "../../apps/cli/src/server/infra/commands.ts";

Deno.test("progress reports the stage without exposing arguments or child output", async () => {
  // Arrange
  const messages: string[] = [];
  const progress = new Progress({
    report(message: string) {
      messages.push(message);
    },
  });

  // Act
  const output = await progress.run(
    "Checking readiness",
    "bin/printf",
    ["%s", "private"],
    "Failed",
    true,
  );

  // Assert
  assert.equal(output, "private");
  assert.deepEqual(messages, ["Checking readiness"]);
});

Deno.test("quiet installation discards the child output", async () => {
  // Arrange
  const progress = new Progress();

  // Act
  const output = await progress.run("Installing", "bin/printf", [
    "%s",
    "private",
  ], "Failed");

  // Assert
  assert.equal(output, "");
});

Deno.test("progress preserves the exit code and redacts child errors", async () => {
  // Arrange
  const progress = new Progress({ report() {} });

  // Act
  const result = progress.run("Installing", "bin/false", ["private"], "Failed");

  // Assert
  await assert.rejects(result, { message: "Failed (exit 1)" });
});
