import { expect, test } from "vitest";
import {
  manageHosts,
  selectHost,
} from "../../../apps/cli/src/hosts/domain/hosts.ts";
import { resolveDeployMode } from "../../../apps/cli/src/commands/domain/deploy.ts";
import * as v from "valibot";
import { tokenGeneration } from "../../../packages/contracts/application.ts";
import {
  decideRegistration,
  resolveRegistrationMode,
} from "../../../apps/cli/src/commands/domain/registration.ts";
import {
  decideTokenIssuance,
  resolveTokenRecovery,
} from "../../../apps/cli/src/commands/domain/token.ts";

const url = "https://deploy.example.com";
const state = Object.freeze({
  hosts: Object.freeze({ pilot: url }),
  active: "pilot",
});

test("adding another host preserves the active selection and the input snapshot", () => {
  // Arrange
  const other = "https://other.example.com";

  // Act
  const decision = manageHosts(state, "add", "other", other);

  // Assert
  expect(decision).toEqual({
    kind: "save",
    next: { hosts: { pilot: url, other }, active: "pilot" },
    output: { name: "other", url: other },
  });
});

test("duplicate host returns a conflict without a write", () => {
  // Arrange
  const other = "https://other.example.com";

  // Act
  const decision = manageHosts(state, "add", "pilot", other);

  // Assert
  expect(decision).toEqual({ error: "duplicate_host" });
});

test("an inherited constructor is not a registered host", () => {
  // Arrange
  const name = "constructor";

  // Act
  const selection = selectHost(state, name);

  // Assert
  expect(selection).toEqual({ error: "unknown_host" });
});

test("a selected host must be an HTTPS origin", () => {
  // Arrange
  const invalid = { hosts: { pilot: url + "/path" }, active: "pilot" };

  // Act
  const selection = selectHost(invalid);

  // Assert
  expect(selection).toEqual({ error: "invalid_origin" });
});

test("interactive registration requests confirmation", () => {
  // Arrange
  const interactive = true;

  // Act
  const mode = resolveRegistrationMode({}, interactive);

  // Assert
  expect(mode).toBe("confirm");
});

test("JSON output suppresses registration prompts", () => {
  // Arrange
  const options = { json: true };

  // Act
  const mode = resolveRegistrationMode(options, true);

  // Assert
  expect(mode).toBe("require-existing");
});

test("explicit registration is allowed in CI", () => {
  // Arrange
  const options = { create: true };

  // Act
  const mode = resolveRegistrationMode(options, false);

  // Assert
  expect(mode).toBe("create");
});

test("operator deployment keeps the application name and file separate", () => {
  // Arrange
  const input = { nameOrFile: "demo", file: "worker.js" };

  // Act
  const mode = resolveDeployMode(input);

  // Assert
  expect(mode).toEqual({ kind: "operator", name: "demo", file: "worker.js" });
});

test("token deployment cannot register a new application", () => {
  // Arrange
  const context = { token: "test_token", base: url };

  // Act
  const mode = resolveDeployMode({ ...context, create: true });

  // Assert
  expect(mode).toEqual({ error: "token_arguments" });
});

test("invalid deploy credentials cannot fall back to an operator session", () => {
  // Arrange
  const context = { token: "", base: url };

  // Act
  const mode = resolveDeployMode({ ...context, nameOrFile: "demo" });

  // Assert
  expect(mode).toEqual({ error: "invalid_token" });
});

test("first registration selects the new host", () => {
  // Arrange
  const empty = { hosts: {} };

  // Act
  const decision = manageHosts(empty, "add", "pilot", url);

  // Assert
  expect(decision).toMatchObject({ kind: "save", next: state });
});

test("selecting a different host leaves the previous snapshot intact", () => {
  // Arrange
  const profiles = Object.freeze({
    hosts: { ...state.hosts, other: "https://other.example.com" },
    active: "pilot",
  });

  // Act
  const decision = manageHosts(profiles, "use", "other");

  // Assert
  expect(decision).toMatchObject({
    kind: "save",
    next: { hosts: profiles.hosts, active: "other" },
  });
});

test("listing hosts reports the active selection without a write", () => {
  // Arrange
  const profiles = {
    hosts: { pilot: url, other: "https://other.example.com" },
    active: "other",
  };

  // Act
  const decision = manageHosts(profiles, "list");

  // Assert
  expect(decision).toEqual({
    kind: "list",
    output: [
      { name: "pilot", url, active: false },
      { name: "other", url: profiles.hosts.other, active: true },
    ],
  });
});

test("token deployment treats a single argument as a file", () => {
  // Arrange
  const context = { token: "test_token", base: url };

  // Act
  const mode = resolveDeployMode({ ...context, nameOrFile: "demo" });

  // Assert
  expect(mode).toMatchObject({
    kind: "token",
    file: "demo",
    base: url,
  });
});

test("an invalid origin returns a decision without throwing", () => {
  // Arrange
  const context = {
    token: "test_token",
    base: "not a URL",
  };

  // Act
  const mode = resolveDeployMode(context);

  // Assert
  expect(mode).toEqual({ error: "invalid_origin" });
});

test("repeating host add for the same origin is a no-op", () => {
  // Arrange
  const name = "pilot";

  // Act
  const result = manageHosts(state, "add", name, url);

  // Assert
  expect(result).toEqual({ kind: "unchanged", output: { name, url } });
});

test("an existing app needs no registration prompt", () => {
  // Arrange
  const exists = true;

  // Act
  const decision = decideRegistration("confirm", exists);

  // Assert
  expect(decision).toBe("use-existing");
});

test("a missing app requires confirmation when prompting is allowed", () => {
  // Arrange
  const exists = false;

  // Act
  const decision = decideRegistration("confirm", exists);

  // Assert
  expect(decision).toBe("confirm");
});

test("a missing app cannot be registered implicitly in CI", () => {
  // Arrange
  const exists = false;

  // Act
  const decision = decideRegistration("require-existing", exists);

  // Assert
  expect(decision).toBe("missing");
});

test.for([
  { generation: 1, status: 200, code: undefined, expected: "accept" },
  { generation: 1, status: 403, code: "FORBIDDEN", expected: "recover" },
  {
    generation: 1,
    status: 409,
    code: "TOKEN_ALREADY_ROTATED",
    expected: "confirmed-replay",
  },
  {
    generation: 0,
    status: 409,
    code: "TOKEN_ALREADY_CREATED",
    expected: "confirmed-replay",
  },
  {
    generation: 1,
    status: 409,
    code: "TOKEN_ALREADY_CREATED",
    expected: "recover",
  },
  {
    generation: 0,
    status: 409,
    code: "TOKEN_ALREADY_ROTATED",
    expected: "recover",
  },
  {
    generation: 1,
    status: 409,
    code: "TOKEN_GENERATION_CONFLICT",
    expected: "recover",
  },
  { generation: 1, status: 500, code: undefined, expected: "recover" },
])(
  "token retry at generation $generation with $status $code resolves to $expected",
  ({ generation, status, code, expected }) => {
    // Arrange
    const original = v.parse(tokenGeneration, generation);

    // Act
    const decision = decideTokenIssuance(
      original,
      "after-uncertain-attempt",
      status,
      code,
    );

    // Assert
    expect(decision).toBe(expected);
  },
);

test("a changed generation after a lost reply means the secret is unavailable", () => {
  // Arrange
  const expected = v.parse(tokenGeneration, 0);
  const current = v.parse(tokenGeneration, 1);

  // Act
  const result = resolveTokenRecovery(expected, current);

  // Assert
  expect(result).toBe("secret-lost");
});

test("an unchanged generation leaves rotation unconfirmed", () => {
  // Arrange
  const expected = v.parse(tokenGeneration, 1);

  // Act
  const result = resolveTokenRecovery(expected, expected);

  // Assert
  expect(result).toBe("unconfirmed");
});

test("an unavailable status leaves token issuance unconfirmed", () => {
  // Arrange
  const expected = v.parse(tokenGeneration, 0);

  // Act
  const result = resolveTokenRecovery(expected, undefined);

  // Assert
  expect(result).toBe("unconfirmed");
});
