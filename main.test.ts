import { describe, expect, it } from "vitest";
import app from "./main.ts";

describe("app", () => {
  it("returns html on /", async () => {
    // Arrange
    const path = "/";

    // Act
    const res = await app.request(path);
    const html = await res.text();

    // Assert
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("Welcome to Deno");
  });

  it("returns json on /api", async () => {
    // Arrange
    const path = "/api";

    // Act
    const res = await app.request(path);
    const body = await res.json();

    // Assert
    expect(body).toEqual({
      message: "Hello, world!",
      time: expect.any(String),
    });
  });
});
