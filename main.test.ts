import { describe, expect, it } from "vitest";
import app from "./main.ts";

describe("app", () => {
  it("returns html on /", async () => {
    const res = await app.request("/");

    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("Welcome to Deno");
  });

  it("returns json on /api", async () => {
    const res = await app.request("/api");

    expect(await res.json()).toEqual({
      message: "Hello, world!",
      time: expect.any(String),
    });
  });
});
