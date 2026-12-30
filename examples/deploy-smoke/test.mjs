import assert from "node:assert/strict";
import test from "node:test";
import worker from "./worker.js";

test("health endpoint returns 200 OK", async () => {
  // Arrange
  const request = new Request("https://example.test/_platform/health");

  // Act
  const response = await worker.fetch(request);

  // Assert
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "OK");
});

test("root returns version and platform metadata", async () => {
  // Arrange
  const request = new Request("https://example.test/");

  // Act
  const response = await worker.fetch(request);
  const body = await response.json();

  // Assert
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-app-version"), "1");
  assert.equal(body.ok, true);
  assert.equal(body.version, "1");
});

test("echo returns method, query and body", async () => {
  // Arrange
  const request = new Request("https://example.test/echo?hello=world", {
    method: "POST",
    body: "ping",
  });

  // Act
  const response = await worker.fetch(request);
  const body = await response.json();

  // Assert
  assert.equal(body.method, "POST");
  assert.deepEqual(body.query, { hello: "world" });
  assert.equal(body.body, "ping");
});

test("status endpoint returns requested HTTP status", async () => {
  // Arrange
  const request = new Request("https://example.test/status?code=503");

  // Act
  const response = await worker.fetch(request);

  // Assert
  assert.equal(response.status, 503);
});

test("unknown path returns 404", async () => {
  // Arrange
  const request = new Request("https://example.test/missing");

  // Act
  const response = await worker.fetch(request);

  // Assert
  assert.equal(response.status, 404);
});
