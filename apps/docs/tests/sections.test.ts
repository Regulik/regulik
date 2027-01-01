import { describe, expect, test } from "vitest";
import { sections } from "../src/lib/sections.ts";
import { source } from "./pages.ts";

const dist = "apps/docs/dist";

// The labels of the header links marked as the current section.
function current(page: string): string[] {
  const html = source(`${dist}/${page}`);

  return [...html.matchAll(/<a [^>]*aria-current="true"[^>]*>\s*([^<]+?)\s*</g)]
    .map((match) => match[1] ?? "");
}

describe("header sections", () => {
  test.for(sections)("$label opens a page of the section", (section) => {
    // Arrange, Act
    const html = source(`${dist}${section.href}index.html`);

    // Assert
    expect(section.href.slice(1)).toContain(section.prefix.replace(/\/$/, ""));
    expect(html).toContain('class="section-links"');
  });

  test.for(
    [
      ["reference/cli/index.html", "Reference"],
      ["how-to/manage-tokens/index.html", "How-to"],
      ["manifesto/index.html", "Manifesto"],
    ] as const,
  )("%s marks %s as current", ([page, label]) => {
    // Arrange, Act
    const marked = current(page);

    // Assert
    expect(new Set(marked)).toEqual(new Set([label]));
  });

  test("the home page belongs to no section", () => {
    // Arrange, Act
    const marked = current("index.html");

    // Assert
    expect(marked).toEqual([]);
  });

  test.for(
    [
      ["index.html", true],
      ["manifesto/index.html", true],
      ["reference/cli/index.html", false],
    ] as const,
  )("%s has its own section menu: %s", ([page, present]) => {
    // Arrange
    const html = source(`${dist}/${page}`);

    // Act
    const found = html.includes('popovertarget="section-menu"');

    // Assert
    expect(found).toBe(present);
  });
});
