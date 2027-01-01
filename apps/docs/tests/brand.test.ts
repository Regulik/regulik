import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { repository, source } from "./pages.ts";

const css = source("apps/docs/src/styles/brand.css");

// Custom properties of one rule, on top of the ones it inherits.
function theme(selector: string, base = new Map<string, string>()) {
  const start = css.indexOf(selector);
  const body = css.slice(start, css.indexOf("}", start));

  return new Map([
    ...base,
    ...[...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
      ([, name = "", value = ""]) => [name, value] as const,
    ),
  ]);
}

const root = theme(":root {");
const dark = theme("::backdrop {", root);
const light = theme('[data-theme="light"] ::backdrop', dark);

function color(tokens: Map<string, string>, name: string): string {
  const value = tokens.get(name) ?? "";
  const reference = value.match(/^var\((--[\w-]+)\)$/)?.[1];

  return reference ? color(tokens, reference) : value;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;

    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];

  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const text = [
  "--sl-color-white",
  "--sl-color-gray-2",
  "--sl-color-gray-3",
  "--sl-color-text-accent",
];

describe("brand colors meet WCAG 2.2 AA", () => {
  test.for(
    ([["dark", dark], ["light", light]] as const).flatMap(([name, tokens]) =>
      text.map((token) => [name, token, tokens] as const)
    ),
  )("%s theme text %s", ([, token, tokens]) => {
    // Arrange
    const background = color(tokens, "--sl-color-bg");

    // Act
    const ratio = contrast(color(tokens, token), background);

    // Assert
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  test("small text on Signal Red is charcoal", () => {
    // Arrange
    const red = color(root, "--rg-signal");

    // Act
    const ratio = contrast(color(root, "--rg-ink"), red);

    // Assert
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});

test("the hero image is square, so Starlight does not crop Ruli", async () => {
  // Arrange
  const file = await readFile(
    repository + "apps/docs/src/assets/ruli-awake.webp",
  );

  // Act
  const chunk = file.toString("ascii", 12, 16);
  const width = file.readUIntLE(24, 3) + 1;
  const height = file.readUIntLE(27, 3) + 1;

  // Assert
  expect(chunk).toBe("VP8X");
  expect(width).toBe(height);
});

test.for(
  [
    ["install", "One command to install"],
    ["file", "One file per app"],
    ["deploy", "Push to deploy"],
    ["agents", "Built for agents"],
  ] as const,
)("the %s card shows a 32 px Solid icon", async ([, title]) => {
  // Arrange
  const html = await readFile(repository + "apps/docs/dist/index.html", "utf8");

  // Act
  const card = html.slice(0, html.indexOf(">" + title + "<"));
  const icon = card.slice(card.lastIndexOf("<svg"));

  // Assert
  expect(icon).toContain('width="32" height="32" viewBox="0 0 32 32"');
  expect(icon).toContain("#FF3B2F");
});

test.for(
  ([["dark", dark], ["light", light]] as const).flatMap(([name, tokens]) =>
    [
      "--rg-code-fg",
      "--rg-term-dim",
      "--rg-term-red",
      "--rg-term-green",
      "--rg-term-yellow",
      "--rg-term-cyan",
    ].map((token) => [name, token, tokens] as const)
  ),
)("%s theme terminal color %s is readable", ([, token, tokens]) => {
  // Arrange
  const background = color(tokens, "--rg-code-bg");

  // Act
  const ratio = contrast(color(tokens, token), background);

  // Assert
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test.for([["dark", dark], ["light", light]] as const)(
  "the %s theme shows the border under the header",
  ([, tokens]) => {
    // Arrange
    const background = color(tokens, "--sl-color-bg-nav");

    // Act
    const border = color(tokens, "--sl-color-hairline-shade");

    // Assert
    expect(border).not.toBe(background);
  },
);
