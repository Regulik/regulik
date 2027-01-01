import { existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { repository, source } from "./pages.ts";

const dist = "apps/docs/dist/";
const pages = [
  "index.html",
  "manifesto/index.html",
  "reference/cli/index.html",
  "404.html",
];

function footer(page: string): string {
  const html = source(dist + page);

  return html.slice(html.indexOf('class="site-footer"')).split("</nav>")[0] ??
    "";
}

describe("footer", () => {
  test.for(pages)("%s warns about untrusted apps", (page) => {
    // Arrange, Act
    const html = footer(page);

    // Assert
    expect(html).toContain("Run only trusted apps.");
    expect(html).toContain("CPU and subrequest limits are not");
  });

  // The link checker only looks at page content, not at components.
  test.for(pages)("%s links only to files of the site", (page) => {
    // Arrange
    const links = [...footer(page).matchAll(/href="(\/[^"]*)"/g)]
      .map((match) => match[1] ?? "");

    // Act
    const missing = links.filter((link) =>
      !existsSync(
        repository + dist + link.slice(1) +
          (link.endsWith("/") ? "index.html" : ""),
      )
    );

    // Assert
    expect(links).toHaveLength(3);
    expect(missing).toEqual([]);
  });
});
