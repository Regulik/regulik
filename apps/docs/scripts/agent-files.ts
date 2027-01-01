// Tidies the Markdown copies of pages and lists them in llms.txt.

// Components and region markers have no meaning outside the HTML page.
export function cleanMarkdown(markdown: string): string {
  return markdown
    .replace(
      /^ *<FeatureCard title="([^"]*)"[^>]*>\n([\s\S]*?)\n *<\/FeatureCard>\n/gm,
      (_, title: string, body: string) =>
        `**${title}**\n${body.replace(/^ +/gm, "")}\n\n`,
    )
    .replace(/^(\{\/\*.*\*\/\}|<!--.*-->)\n/gm, "")
    .replace(
      /^<[A-Z]\w* \/>$/gm,
      "_The HTML version of this page has an interactive example here._",
    )
    .replace(/\n{3,}/g, "\n\n");
}

export interface PageLink {
  path: string;
  title: string;
  description: string;
}

export function pageIndex(site: string, pages: PageLink[]): string {
  const lines = pages
    .toSorted((a, b) => a.path.localeCompare(b.path))
    .map((page) =>
      `- [${page.title}](${new URL(page.path, site).href}): ${page.description}`
    );

  return "\n## Pages\n\n" + lines.join("\n") + "\n";
}
