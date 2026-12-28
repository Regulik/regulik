import * as v from "valibot";
import { installationRevision } from "../../../packages/contracts/installation.ts";
import { expect, test } from "vitest";
import {
  applicationsDomain,
  type ControlOrigin,
  controlOrigin,
  decideLoginInstallation,
  decideSignInOrigin,
  deriveApplicationsDomain,
  type Installation,
  originFromTrustedProxy,
  parseControlOrigin,
} from "../../../apps/control/src/installation/domain/installation.ts";

function origin(value: string): ControlOrigin {
  return v.parse(controlOrigin, value);
}

function domain(value: string) {
  return v.parse(applicationsDomain, value);
}

const stored: Installation = {
  controlOrigin: origin("admin.example.com:8443"),
  applicationsDomain: domain("apps.example.com"),
  revision: v.parse(installationRevision, 1),
};

test("stored installation is reused for the matching candidate origin", () => {
  // Arrange
  const candidate = origin("admin.example.com:8443");

  // Act
  const decision = decideLoginInstallation(stored, candidate);

  // Assert
  expect(decision).toEqual({ kind: "reuse", installation: stored });
});

test("stored installation rejects a different candidate origin", () => {
  // Arrange
  const candidate = origin("other.example.com");

  // Act
  const decision = decideLoginInstallation(stored, candidate);

  // Assert
  expect(decision).toEqual({ error: "origin_conflict" });
});

test("missing domain is derived as apps. plus full origin hostname", () => {
  // Arrange
  const candidate = origin("admin.example.com:8443");

  // Act
  const decision = decideLoginInstallation(undefined, candidate);

  // Assert
  expect(decision).toEqual({
    kind: "initialize",
    installation: {
      controlOrigin: "admin.example.com:8443",
      applicationsDomain: "apps.admin.example.com",
    },
  });
});

test.for(["127.0.0.1:8443", "localhost", "[::1]:8443"])(
  "domain derivation for %s requests an explicit zone",
  (value) => {
    // Arrange
    const candidate = origin(value);

    // Act
    const decision = decideLoginInstallation(undefined, candidate);

    // Assert
    expect(decision).toEqual({ error: "domain_required" });
  },
);

test("missing candidate origin returns typed error", () => {
  // Act & Assert
  expect(decideLoginInstallation(undefined, undefined))
    .toEqual({ error: "origin_required" });
  expect(deriveApplicationsDomain(origin("a.b.example.com")))
    .toBe("apps.a.b.example.com");
});

test("trusted proxy origin uses host and https proto, never Origin as source", () => {
  // Arrange
  const input = {
    host: "Admin.Example.com:8443",
    forwardedProto: "https",
    originHeader: "https://admin.example.com:8443",
  };

  // Act
  const decision = originFromTrustedProxy(input);

  // Assert
  expect(decision).toEqual({
    kind: "origin",
    origin: "admin.example.com:8443",
  });
});

test.for([
  {
    host: "admin.example.com",
    forwardedProto: "http",
    originHeader: "https://admin.example.com",
    error: "invalid_origin",
  },
  {
    host: "admin.example.com",
    forwardedProto: "https",
    originHeader: "https://evil.example.com",
    error: "origin_mismatch",
  },
  {
    host: "admin.example.com",
    forwardedProto: "https",
    originHeader: null,
    error: "origin_mismatch",
  },
  {
    host: "evil.example.com,admin.example.com",
    forwardedProto: "https",
    originHeader: "https://admin.example.com",
    error: "invalid_origin",
  },
  {
    host: "user@admin.example.com",
    forwardedProto: "https",
    originHeader: "https://admin.example.com",
    error: "invalid_origin",
  },
])("untrusted proxy origin input %# is rejected", ({ error, ...input }) => {
  // Act
  const decision = originFromTrustedProxy(input);

  // Assert
  expect(decision).toEqual({ error });
});

const maxDnsName = [
  "a".repeat(63),
  "b".repeat(63),
  "c".repeat(63),
  "d".repeat(61),
].join(".");

test.each([
  [maxDnsName, maxDnsName],
  ["localhost:1", "localhost:1"],
  ["xn--bcher-kva", "xn--bcher-kva"],
  ["[::1]:65535", "[::1]:65535"],
  ["xn--bcher-kva.example.", "xn--bcher-kva.example."],
  ["admin.example.com", "admin.example.com"],
  ["admin.example.com:8443", "admin.example.com:8443"],
  ["127.0.0.1:8443", "127.0.0.1:8443"],
])("parseControlOrigin converts %s to %s", (input, expected) => {
  // Act
  const parsed = parseControlOrigin(input);

  // Assert
  expect(parsed).toBe(expected);
});

test.each([
  "admin.example.com:0",
  "admin.example.com:65536",
  "[::1]:0",
  ".example.com",
  "admin..example.com",
  "admin.example.com..",
  "-admin.example.com",
  "admin-.example.com",
  "bad_name.example.com",
  "admin.xn--a",
  "xn--a",
  "a".repeat(64) + ".example.com",
  maxDnsName + "d",
  "https://admin.example.com",
  "http://admin.example.com",
  "admin.example.com/",
  "admin.example.com:443",
  "user@admin.example.com",
  "admin.example.com/path",
])("parseControlOrigin rejects invalid input %s", (input) => {
  // Act & Assert
  expect(parseControlOrigin(input)).toBeUndefined();
});

test("sign-in uses the stored origin regardless of the proxy host", () => {
  // Arrange
  const input = {
    host: "127.0.0.1:3000",
    forwardedProto: null,
    originHeader: "https://admin.example.com:8443",
  };

  // Act
  const decision = decideSignInOrigin(stored, input);

  // Assert
  expect(decision).toEqual({ kind: "origin", origin: stored.controlOrigin });
});

test("sign-in rejects an origin that differs from the stored one", () => {
  // Arrange
  const input = {
    host: "other.example.com",
    forwardedProto: "https",
    originHeader: "https://other.example.com",
  };

  // Act
  const decision = decideSignInOrigin(stored, input);

  // Assert
  expect(decision).toEqual({ error: "origin_mismatch" });
});
