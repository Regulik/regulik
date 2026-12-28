import type { Login } from "../../../apps/cli/src/commands/infra/control-api/responses.ts";
import { expect, test } from "vitest";
import {
  formatLogin,
  reportAuthResponse,
} from "../../../apps/cli/src/commands/infra/cli/auth-output.ts";
import type { Output } from "../../../apps/cli/src/commands/infra/cli/output.ts";
import type { Reply } from "../../../apps/cli/src/commands/infra/control-api/request.ts";
import type { Terminal } from "../../../apps/cli/src/shared/infra/cli/ui.ts";

const terminal: Terminal = { columns: 80, color: false };
const host = { name: "pilot", base: "https://pilot.test" };

function recordingOutput() {
  const failures: { message: string; example: string | undefined }[] = [];
  const reported: string[] = [];
  const output: Output = {
    print() {
      throw new Error("Unexpected print call");
    },
    fail(message, example) {
      failures.push({ message, example });
    },
    reportResponse(reply, format) {
      reported.push(reply.ok && format ? format(reply.data, terminal) : "");
    },
  };

  return { output, failures, reported };
}

test("login card aligns the active badge and shows the app list command", () => {
  // Arrange
  const sessionHost = host;

  // Act
  const output = formatLogin(sessionHost, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ● pilot                                  Signed in
    https://pilot.test

  ✓ Signed in

    $ ruli app list`,
  );
});

test("failed login reports a retry command without rendering a success card", () => {
  // Arrange
  const reply: Reply<Login> = {
    ok: false,
    error: {},
    response: new Response(null, { status: 401 }),
  };
  const recorder = recordingOutput();

  // Act
  reportAuthResponse(recorder.output, reply, host, "login");

  // Assert
  expect(recorder.failures).toEqual([
    { message: "Login failed", example: "ruli auth login" },
  ]);
  expect(recorder.reported).toEqual([]);
});

test("failed remote logout explains that remote logout failed", () => {
  // Arrange
  const reply: Reply<Login> = {
    ok: false,
    error: {},
    response: new Response(null, { status: 500 }),
  };
  const recorder = recordingOutput();

  // Act
  reportAuthResponse(recorder.output, reply, host, "logout");

  // Assert
  expect(recorder.failures).toEqual([
    {
      message: "Remote logout failed",
      example: "ruli auth logout",
    },
  ]);
  expect(recorder.reported).toEqual([]);
});

test("login card with installation shows addresses and both isolation choices", () => {
  // Arrange
  const installation: Login["installation"] = {
    controlOrigin: "https://admin.example.com",
    applicationsDomain: "apps.example.com",
    exampleApplicationUrl: "https://app.apps.example.com",
    dnsStatus: "unverified" as const,
    tlsStatus: "unverified" as const,
    revision: 1,
  };

  // Act
  const output = formatLogin(host, terminal, installation);

  // Assert
  expect(output).toContain("https://admin.example.com");
  expect(output).toContain("apps.example.com");
  expect(output).toContain("https://app.apps.example.com");
  expect(output).toContain("unverified / unverified");
  expect(output).toContain("standard");
  expect(output).toContain("example-apps.net");
  expect(output).toContain("$ ruli domain origin admin.example.com");
  expect(output).toContain("$ ruli domain apps example-apps.net\n");
});

test.for([true, false])(
  "reportAuthResponse shows domain notice only when Control marks firstLogin %s",
  (firstLogin) => {
    // Arrange
    const installation: Login["installation"] = {
      controlOrigin: "https://admin.example.com",
      applicationsDomain: "apps.example.com",
      exampleApplicationUrl: "https://app.apps.example.com",
      dnsStatus: "unverified",
      tlsStatus: "unverified",
      revision: 1,
    };
    const recorder = recordingOutput();
    const reply: Reply<Login> = {
      ok: true,
      response: new Response(null, { status: 200 }),
      data: { status: "authenticated", firstLogin, installation },
    };

    // Act
    reportAuthResponse(recorder.output, reply, host, "login");

    // Assert
    expect(recorder.reported).toHaveLength(1);
    expect(recorder.reported[0]).toBe(
      formatLogin(host, terminal, firstLogin ? installation : undefined),
    );
  },
);
