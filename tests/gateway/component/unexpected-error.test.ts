import { component as it } from "../support/fixtures/component.ts";
import { expect, vi } from "vitest";
import gateway from "../../../apps/gateway/src/main.ts";
import internal from "../../../apps/gateway/src/internal.ts";

function captureErrors() {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  return {
    log,
    [Symbol.asyncDispose]() {
      log.mockRestore();
      return Promise.resolve();
    },
  };
}

it.for(["public", "internal"])(
  "logs unexpected errors privately on the %s listener",
  async (listener, { env, route, request }) => {
    // Arrange
    await using errors = captureErrors();
    const failure = new TypeError("private details");
    env.routes = { fetch: () => Promise.reject(failure) };

    // Act
    const response = listener === "public"
      ? await gateway.fetch(request, env)
      : await internal.request("/_internal/confirm", {
        method: "POST",
        body: JSON.stringify(route),
      }, env);

    // Assert
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      code: "INTERNAL_ERROR",
      message: "An unexpected gateway error occurred.",
      statusCode: "INTERNAL_SERVER_ERROR",
    });
    expect(errors.log).toHaveBeenCalledWith(expect.any(String), failure);
  },
);

it("distinguishes a failed body read from malformed JSON", async ({ env }) => {
  // Arrange
  await using errors = captureErrors();
  const request = new Request("https://localhost/_internal/validate", {
    method: "POST",
    body: "{}",
  });
  await request.text();

  // Act
  const response = await internal.fetch(request, env);

  // Assert
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ code: "INTERNAL_ERROR" });
  expect(errors.log).toHaveBeenCalledOnce();
});
