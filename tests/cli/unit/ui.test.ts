import { expect, test } from "vitest";
import {
  badge,
  createUi,
  type Terminal,
} from "../../../apps/cli/src/shared/infra/cli/ui.ts";
import {
  formatLogin,
  formatLogout,
} from "../../../apps/cli/src/commands/infra/cli/auth-output.ts";

function hosts(terminal: Terminal) {
  const ui = createUi(terminal);
  const rows = [
    { name: "dev", url: "https://dev.test", active: true },
    { name: "staging", url: "https://staging.test", active: false },
  ];

  return ui.table({
    title: "Hosts",
    rows,
    columns: [
      { title: "NAME", value: (host) => host.name, style: ui.bold },
      { title: "URL", value: (host) => host.url, style: ui.link },
    ],
    compact: (host) =>
      ui.compactRow(
        host.name,
        host.url,
        badge(host.active ? "Active" : "Saved", host.active),
      ),
  });
}

test("table measures plain cells before applying colors and hyperlinks", () => {
  // Arrange
  const terminal = { columns: 31, color: true };

  // Act
  const output = hosts(terminal);

  // Assert
  expect(output).toContain("NAME     URL");
  expect(output).toContain(
    "\x1b[1mdev\x1b[0m      \x1b[36m\x1b]8;;https://dev.test",
  );
});

test("compact host rows retain full links when the table cannot fit", () => {
  // Arrange
  const terminal = { columns: 30, color: false };

  // Act
  const output = hosts(terminal);

  // Assert
  expect(output).toContain(
    "  dev  ● Active\n    https://dev.test\n\n  staging  ○ Saved\n    https://staging.test",
  );
});

test("narrow sections place long values below their labels", () => {
  // Arrange
  const ui = createUi({ columns: 24, color: false });

  // Act
  const output = ui.section("Build", { Commit: "abcd1234" });

  // Assert
  expect(output).toBe("  Build\n    Commit\n      abcd1234");
});

test("an unsafe hyperlink cannot terminate its own OSC sequence", () => {
  // Arrange
  const ui = createUi({ columns: 80, color: true });

  // Act
  const render = () => ui.link("https://example.test/\x07");

  // Assert
  expect(render).toThrow("Invalid terminal link");
});

test("login shows the shared success card and next command", () => {
  // Arrange
  const host = { name: "pilot", base: "https://pilot.test" };
  const terminal = { columns: 80, color: false };

  // Act
  const output = formatLogin(host, terminal);

  // Assert
  expect(output).toContain("✓ Signed in");
  expect(output).toContain("$ ruli app list");
});

test("logout shows the shared success card and login command", () => {
  // Arrange
  const host = { name: "pilot", base: "https://pilot.test" };
  const terminal = { columns: 80, color: false };

  // Act
  const output = formatLogout(host, terminal);

  // Assert
  expect(output).toContain("✓ Signed out");
  expect(output).toContain("$ ruli auth login");
});
