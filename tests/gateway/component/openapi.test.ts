import { expect, test } from "vitest";
import gateway from "../../../apps/gateway/src/internal.ts";
import { component } from "../support/fixtures/component.ts";
import { contract } from "../../support/openapi.ts";

const internal = contract("gateway");

test("Gateway internal paths and methods match OpenAPI", () => {
  // Arrange
  const routes = gateway.routes;

  // Act
  const registered = routes.map(({ method, path }) => ({ method, path }));

  // Assert
  internal.routes(registered);
});

component.for(["validate", "confirm"])(
  "Gateway %s accepts and returns the documented data",
  async (action, { route, env }) => {
    // Arrange
    const path = "/_internal/" + action;

    // Act
    const response = await gateway.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(route),
    }, env);

    // Assert
    expect(response.status).toBe(200);
    internal.body(path, route);
    await internal.response("post", path, response);
  },
);

test("Gateway health is plain text", async () => {
  // Arrange
  const path = "/_internal/health";

  // Act
  const response = await gateway.request(path);

  // Assert
  expect(response.status).toBe(200);
  await internal.response("get", path, response);
});
