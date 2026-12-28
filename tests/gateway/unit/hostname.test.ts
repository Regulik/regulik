import { expect, it } from "vitest";
import { normalizeHost } from "../../../apps/gateway/src/routing/domain/hostname.ts";

it("normalizes the host name", () => {
  // Arrange
  const host = "ONE.apps.example.com.:8080";

  // Act
  const result = normalizeHost(host);

  // Assert
  expect(result).toBe("one.apps.example.com");
});

it.each([
  "../../a.com",
  "a.com:65536",
  "a.com:80:80",
  "a..com",
  "a.com%2f",
  "-a.com",
  "app.123.:443",
  "127.1",
  "APP.0xFF",
])("rejects invalid host %s", (host) => {
  // Arrange
  const requestHost = host;

  // Act
  const result = normalizeHost(requestHost);

  // Assert
  expect(result).toBeNull();
});

it("accepts a canonical Punycode label", () => {
  // Arrange
  const host = "xn--bcher-kva.example.com";

  // Act
  const result = normalizeHost(host);

  // Assert
  expect(result).toBe(host);
});
