import { expect, test } from "vitest";
import { parseEnvironment } from "../../../apps/control/src/config.ts";

test("an empty environment uses the service defaults", () => {
  // Arrange
  const env = {};

  // Act
  const environment = parseEnvironment(env);

  // Assert
  expect(environment).toEqual({
    DATABASE_PATH: "/var/lib/regulik/control.db",
    ARTIFACTS_PATH: "/var/lib/regulik/artifacts",
    GATEWAY_URL: "http://127.0.0.1:8081",
    ROUTES_PATH: "/var/lib/regulik/routes",
    CREDENTIALS_DIRECTORY: "/run/credentials/regulik",
    PORT: 3000,
  });
});

test.for(["", "0", "65536", "-1", "1e3", "http"])(
  "rejects PORT %j",
  (port) => {
    // Arrange
    const env = { PORT: port };

    // Act
    const parse = () => parseEnvironment(env);

    // Assert
    expect(parse).toThrow("Invalid environment variables: PORT");
  },
);
