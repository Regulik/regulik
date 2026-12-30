import { expect, test, vi } from "vitest";
import {
  formatServerReady,
  ServerProgress,
  serverReady,
} from "../../../apps/cli/src/commands/infra/cli/server-output.ts";

test("server progress prints one heading and includes elapsed time", () => {
  // Arrange
  using log = vi.spyOn(console, "error").mockImplementation(() => {});
  const progress = new ServerProgress({ columns: 80, color: false });

  // Act
  progress.report("Building the Regulik image");
  progress.report("Building the Regulik image", 15);

  // Assert
  expect(log.mock.calls).toEqual([
    ["\n  Installing Regulik\n"],
    ["  ○ Building the Regulik image…"],
    ["  ○ Building the Regulik image… · 15s"],
  ]);
});

test("server readiness uses the standard status, link and command styles", () => {
  // Arrange
  const url = "https://deploy.example.com";
  const ready = serverReady(url);

  // Act
  const page = formatServerReady(ready, {
    columns: 30,
    color: true,
  });

  // Assert
  expect(page).toContain("\x1b[32mReady\x1b[0m");
  expect(page).toContain("\x1b]8;;" + url);
  expect(page).toContain("\x1b[32m✓\x1b[0m");
  expect(ready.commands).toEqual([
    "ruli host add my-regulik --url " + url,
    "ruli auth login",
  ]);
  for (const command of ready.commands) {
    expect(page).toContain("\x1b[36m$ " + command + "\x1b[0m");
  }
});
