import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { documentationApp } from "../../../packages/api/docs.ts";
import { expect, test } from "vitest";

test.for(["control", "gateway"])(
  "live %s OpenAPI matches the generated contract",
  async (service) => {
    // Arrange
    const docs = await documentationApp();
    const expected = parse(
      readFileSync(
        "packages/api/generated/" + service + ".openapi.yaml",
        "utf8",
      ),
    );

    // Act
    const response = await docs.request("/" + service + "/openapi");

    // Assert
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expected);
  },
);
