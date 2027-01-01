import { describe, expect, test } from "vitest";
import samples from "../src/data/transcripts.json" with { type: "json" };
import { pages, source } from "./pages.ts";

const docs = "apps/docs/src/content/docs/";

// Every generated ruli output, with the page that shows it.
const outputs = pages.filter((page) => page.startsWith(docs)).flatMap((page) =>
  [...source(page).matchAll(/generated:output:([a-z-]+) /g)].map((match) =>
    [page.slice(docs.length).replace(/\.mdx?$/, ""), match[1] ?? ""] as const
  )
);

// The text of the colored code blocks of a built page.
function coloredBlocks(html: string): string[] {
  return html.split('<pre data-language="text">').slice(1)
    .map((rest) => rest.slice(0, rest.indexOf("</pre>")))
    .filter((block) => block.includes('class="term-'))
    .map((block) =>
      block.split('<div class="ec-line">').slice(1)
        .map((line) => line.replace(/<[^>]+>|\n/g, ""))
        .join("\n")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replace(
          /&#x([0-9A-F]+);/gi,
          (_, code: string) => String.fromCodePoint(parseInt(code, 16)),
        )
    );
}

describe("ruli output in the pages", () => {
  test.for(outputs)("%s shows %s in color", ([page, id]) => {
    // Arrange
    const html = source(`apps/docs/dist/${page}/index.html`);
    const sample = samples.find((item) => item.id === id);

    // Act
    const blocks = coloredBlocks(html);

    // Assert
    expect(blocks).toContain(sample?.output);
  });
});
