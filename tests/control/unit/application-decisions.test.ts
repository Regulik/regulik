import { expect, test } from "vitest";
import * as v from "valibot";
import { decideRegistration } from "../../../apps/control/src/applications/domain/registration.ts";
import {
  checkCreation,
  decideRotation,
} from "../../../apps/control/src/applications/domain/token.ts";
import { describe } from "../../../apps/control/src/applications/domain/application.ts";
import {
  applicationName,
  tokenGeneration,
} from "../../../packages/contracts/application.ts";
import {
  hostname,
  routeManifest,
} from "../../../packages/contracts/route-manifest.ts";

const name = v.parse(applicationName, "demo");
const domain = v.parse(hostname, "apps.example.com");
const application = Object.freeze({
  id: v.parse(routeManifest.entries.applicationId, "app_1"),
  name,
  domain: {
    hostname: v.parse(hostname, "demo.previous.example.com"),
    state: "active" as const,
  },
  activeReleaseId: v.parse(routeManifest.entries.releaseId, "rel_1"),
  revision: v.parse(routeManifest.entries.revision, 1),
  tokenGeneration: v.parse(tokenGeneration, 1),
  createdAt: new Date("2026-12-01T00:00:00Z"),
});

test("first registration reserves a pending address in the current domain", () => {
  // Arrange
  const allowCreate = true;

  // Act
  const decision = decideRegistration(name, domain, allowCreate, undefined);

  // Assert
  expect(decision).toEqual({
    kind: "register",
    domain: { hostname: "demo.apps.example.com", state: "pending" },
  });
});

test("registration preserves an existing application after a domain change", () => {
  // Arrange
  const allowCreate = true;

  // Act
  const decision = decideRegistration(name, domain, allowCreate, application);

  // Assert
  expect(decision).toEqual({ kind: "reuse", application });
});

test("rotation cannot register a missing application", () => {
  // Arrange
  const expectedGeneration = application.tokenGeneration;

  // Act
  const decision = decideRotation(undefined, undefined, expectedGeneration);

  // Assert
  expect(decision).toEqual({ error: "not_found" });
});

test("registration rejects hostnames exceeding the route filename limit", () => {
  // Arrange
  const longDomain = v.parse(
    hostname,
    Array(4).fill("a".repeat(61)).join("."),
  );

  // Act
  const decision = decideRegistration(name, longDomain, true, undefined);

  // Assert
  expect(decision).toEqual({ error: "invalid_hostname" });
});

test("creation cannot replace a credential", () => {
  // Arrange
  const current = { application, hasToken: true };

  // Act
  const decision = checkCreation(current, undefined, true);

  // Assert
  expect(decision).toEqual({ error: "token_exists" });
});

test("rotation preserves the original hostname and active release", () => {
  // Arrange
  const current = { application, hasToken: true };

  // Act
  const decision = decideRotation(
    current,
    undefined,
    application.tokenGeneration,
  );

  // Assert
  expect(decision).toEqual({ application });
});

test("an application with a confirmed release is ready", () => {
  // Arrange
  const current = application;

  // Act
  const view = describe(current);

  // Assert
  expect(view.status).toBe("ready");
});

test("the view computes the URL and reports the domain apart from the release", () => {
  // Arrange
  const current = {
    ...application,
    activeReleaseId: null,
    domain: { ...application.domain, state: "active" as const },
  };

  // Act
  const view = describe(current);

  // Assert
  expect(view).toMatchObject({
    url: "https://demo.previous.example.com",
    status: "registered",
    domain: { hostname: "demo.previous.example.com", state: "active" },
  });
});
