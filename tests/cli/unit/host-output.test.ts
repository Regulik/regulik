import { expect, test } from "vitest";
import {
  formatHostList,
  reportHostResult,
} from "../../../apps/cli/src/commands/infra/cli/host-output.ts";
import type { Output } from "../../../apps/cli/src/commands/infra/cli/output.ts";
import type { Terminal } from "../../../apps/cli/src/shared/infra/cli/ui.ts";
import type { HostResult } from "../../../apps/cli/src/hosts/service/profile.ts";

const terminal = { columns: 80, color: false };
const hosts = [
  { name: "pilot", url: "https://pilot.test", active: true },
  { name: "west", url: "https://west.example.com", active: false },
];

function recordingOutput(screen: Terminal) {
  const printed: string[] = [];
  const failures: {
    message: string;
    example: string | undefined;
    detail: string | undefined;
  }[] = [];
  const output: Output = {
    print(value, format) {
      printed.push(
        format ? format(value, screen).slice(1, -1) : String(value),
      );
    },
    fail(message, example, detail) {
      failures.push({ message, example, detail });
    },
    reportResponse() {
      throw new Error("Unexpected HTTP response reporting");
    },
  };

  return { output, printed, failures };
}

test("host table aligns statuses and shows the switch hint", () => {
  // Arrange
  const list = hosts;

  // Act
  const output = formatHostList(list, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  Hosts                             2 total

  NAME   STATUS    URL
  pilot  ● Active  https://pilot.test
  west   ○ Saved   https://west.example.com

  Switch with ruli host use <name>`,
  );
});

test("narrow host list keeps full URLs and omits the switch hint", () => {
  // Arrange
  const narrow = { columns: 30, color: false };

  // Act
  const output = formatHostList(hosts, narrow);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  Hosts                2 total

  pilot  ● Active
    https://pilot.test

  west  ○ Saved
    https://west.example.com`,
  );
});

test("single host list omits the switch hint even on a wide terminal", () => {
  // Arrange
  const single = hosts.slice(0, 1);

  // Act
  const output = formatHostList(single, terminal);

  // Assert
  expect(output).toContain("  pilot  ● Active  https://pilot.test");
  expect(output).not.toContain("Switch with");
});

test("empty host list shows the full add command", () => {
  // Arrange
  const list: typeof hosts = [];

  // Act
  const output = formatHostList(list, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  No hosts yet.

  Add your first host
    $ ruli host add pilot --url https://deploy.example.com`,
  );
});

test.for(["https://pilot.test/path", "http://pilot.test"])(
  "host list rejects non-origin URL %s",
  (url) => {
    // Arrange
    const list = [{ name: "pilot", url, active: true }];

    // Act
    const render = () => formatHostList(list, terminal);

    // Assert
    expect(render).toThrow(/^Invalid host URL in hosts\.json$/);
  },
);

test("adding a second host renders its Saved badge and activation command", () => {
  // Arrange
  const result: HostResult = {
    kind: "save",
    action: "add",
    output: { name: "west", url: "https://west.test" },
    active: false,
  };
  const recorder = recordingOutput(terminal);

  // Act
  reportHostResult(recorder.output, result);

  // Assert
  expect(recorder.printed).toEqual([
    `  ○ west                                       Saved
    https://west.test

  ✓ Host added

    $ ruli host use west`,
  ]);
  expect(recorder.failures).toEqual([]);
});

test("re-adding the active host confirms it is already saved without use command", () => {
  // Arrange
  const result: HostResult = {
    kind: "unchanged",
    action: "add",
    output: { name: "pilot", url: "https://pilot.test" },
    active: true,
  };
  const recorder = recordingOutput(terminal);

  // Act
  reportHostResult(recorder.output, result);

  // Assert
  expect(recorder.printed).toEqual([
    `  ● pilot                                     Active
    https://pilot.test

  ✓ Host already saved`,
  ]);
});

test.for(
  [
    { error: "unknown_host", message: "Unknown host" },
    { error: "duplicate_host", message: "Host already exists" },
  ] as const,
)("host error $error suggests listing hosts", ({ error, message }) => {
  // Arrange
  const result: HostResult = { kind: "error", error, message };
  const recorder = recordingOutput(terminal);

  // Act
  reportHostResult(recorder.output, result);

  // Assert
  expect(recorder.failures).toEqual([
    {
      message,
      example: "ruli host list",
      detail: undefined,
    },
  ]);
  expect(recorder.printed).toEqual([]);
});

test("invalid origin host error suggests the full add command", () => {
  // Arrange
  const result: HostResult = {
    kind: "error",
    error: "invalid_origin",
    message: "Expected an HTTPS origin without a path",
  };
  const recorder = recordingOutput(terminal);

  // Act
  reportHostResult(recorder.output, result);

  // Assert
  expect(recorder.failures).toEqual([
    {
      message: "Expected an HTTPS origin without a path",
      example: "ruli host add pilot --url https://deploy.example.com",
      detail: undefined,
    },
  ]);
});
