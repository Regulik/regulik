import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { type Asset, createSite } from "../worker/site.ts";

const page = "<h1>Guide</h1>";
const stored = (text: string): Asset => [
  Buffer.from(text).toString("base64"),
  0,
  "hash",
];
const site = createSite({
  "index.html": stored("home"),
  "guide/index.html": [brotliCompressSync(page).toString("base64"), 1, "guide"],
  "guide.md": stored("# Guide"),
  "_astro/app.js": stored("js"),
  "404.html": stored("missing"),
});

function get(path: string, init?: RequestInit): Response {
  return site.fetch(new Request("https://docs.example.com" + path, init));
}

describe("documentation worker", () => {
  test("answers the platform health check", async () => {
    // Arrange, Act
    const response = get("/_platform/health");

    // Assert
    expect([response.status, await response.text()]).toEqual([200, "OK"]);
  });

  test("decompresses for a client without Brotli", async () => {
    // Arrange, Act
    const response = get("/guide/");

    // Assert
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(await response.text()).toBe(page);
  });

  test("sends the stored Brotli bytes to a client that accepts them", async () => {
    // Arrange
    const headers = { "accept-encoding": "gzip, br" };

    // Act
    const response = get("/guide/", { headers });

    // Assert
    expect(response.headers.get("content-encoding")).toBe("br");
    expect(brotliDecompressSync(await response.arrayBuffer()).toString()).toBe(
      page,
    );
  });

  test.for(["br;q=0", "gzip", "identity"])(
    "does not send Brotli for Accept-Encoding: %s",
    (encoding) => {
      // Arrange
      const headers = { "accept-encoding": encoding };

      // Act
      const response = get("/guide/", { headers });

      // Assert
      expect(response.headers.get("content-encoding")).toBeNull();
    },
  );

  test("returns Markdown on a page URL when asked", async () => {
    // Arrange
    const headers = { accept: "text/markdown" };

    // Act
    const response = get("/guide/", { headers });

    // Assert
    expect(response.headers.get("content-type")).toContain("text/markdown");
    expect(await response.text()).toBe("# Guide");
  });

  test("redirects a page URL without its slash", () => {
    // Arrange, Act
    const response = get("/guide?q=1");

    // Assert
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("/guide/?q=1");
  });

  test("revalidates by ETag", () => {
    // Arrange
    const headers = { "if-none-match": 'W/"guide"' };

    // Act
    const response = get("/guide/", { headers });

    // Assert
    expect(response.status).toBe(304);
  });

  test.for(
    [
      ["/_astro/app.js", "public, max-age=31536000, immutable"],
      ["/", "no-cache"],
    ] as const,
  )("caches %s as %s", ([path, policy]) => {
    // Arrange, Act
    const response = get(path);

    // Assert
    expect(response.headers.get("cache-control")).toBe(policy);
  });

  test.for(["/missing", "/__proto__", "/constructor"])(
    "answers 404 for %s",
    async (path) => {
      // Arrange, Act
      const response = get(path);

      // Assert
      expect([response.status, await response.text()]).toEqual([
        404,
        "missing",
      ]);
    },
  );

  test("refuses other methods", () => {
    // Arrange, Act
    const response = get("/", { method: "POST" });

    // Assert
    expect(response.status).toBe(405);
  });
});
