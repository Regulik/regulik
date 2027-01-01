import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { cardFor } from "../src/lib/social-cards.ts";
import { repository } from "./pages.ts";

const dist = repository + "apps/docs/dist/";

const built = readdirSync(dist, { recursive: true, encoding: "utf8" })
  .filter((path) => path.endsWith(".html"));

function meta(html: string, key: string): string {
  const tag = new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`);

  return html.match(tag)?.[1] ?? "";
}

// Width and height from the first start-of-frame marker of a JPEG.
function jpegSize(bytes: Buffer): [number, number] {
  let offset = 2;
  while (![0xc0, 0xc2].includes(bytes.readUInt8(offset + 1))) {
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }

  return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
}

describe("shared links", () => {
  test.for(built)("%s has a card that exists", (page) => {
    // Arrange
    const html = readFileSync(dist + page, "utf8");

    // Act
    const image = new URL(meta(html, "og:image"));
    const file = dist + image.pathname.slice(1);

    // Assert
    expect(meta(html, "twitter:image")).toBe(image.href);
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(meta(html, "og:image:alt")).not.toBe("");
    expect(jpegSize(readFileSync(file))).toEqual([1200, 630]);
    // WhatsApp drops larger preview images.
    expect(statSync(file).size).toBeLessThan(300_000);
  });

  test.for(
    [
      ["", "home"],
      ["reference/cli", "home"],
      ["tutorials/first-app", "tutorials"],
      ["tutorials/build-with-an-agent", "agent"],
      ["agents", "agent"],
      ["manifesto", "manifesto"],
    ] as const,
  )("page %s uses the %s card", ([page, name]) => {
    // Arrange, Act
    const card = cardFor(page);

    // Assert
    expect(card.name).toBe(name);
  });
});
