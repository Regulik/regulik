import { describe, expect, test } from "vitest";
import commands from "../src/data/commands.json" with { type: "json" };
import { codeBlocks, pages, source } from "./pages.ts";

// `ruli` lines of shell blocks and inline `ruli …` spans.
function invocations(markdown: string): string[] {
  const lines = codeBlocks(markdown, "sh").join("\n").split("\n");
  const inline = [...markdown.matchAll(/`(ruli [^`\n]+)`/g)].map((match) =>
    match[1] ?? ""
  );

  return [...lines, ...inline]
    .map((line) => line.trim().replace(/(\s+#|\s+\|).*$/, ""))
    .filter((line) => line.startsWith("ruli "));
}

// Explains what a command line gets wrong according to the real command tree.
function problem(line: string): string | undefined {
  const words = line.split(/\s+/);
  const command = commands.findLast((candidate) =>
    candidate.path ===
      words.slice(0, candidate.path.split(" ").length).join(" ")
  );
  if (!command) return `no ruli command in: ${line}`;

  let positional = 0;
  const rest = words.slice(command.path.split(" ").length);
  for (let index = 0; index < rest.length; index++) {
    const word = rest[index] ?? "";
    if (word === "--help" || word === "--version") continue;
    if (!word.startsWith("-")) {
      positional++;
      continue;
    }

    const option = command.options.find((item) => item.flag === word);
    if (!option) return `${command.path} has no option ${word}`;
    if (option.takesValue) index++;
  }

  return positional > command.arguments.length
    ? `${command.path} does not accept: ${line}`
    : undefined;
}

describe("documented ruli commands", () => {
  test.for(pages)("%s only uses commands that exist", (page) => {
    // Arrange
    const lines = invocations(source(page));

    // Act
    const problems = lines.map(problem).filter(Boolean);

    // Assert
    expect(problems).toEqual([]);
  });

  test.for(
    [
      ["ruli app token destroy demo", "ruli app token does not accept"],
      ["ruli deploy demo --force", "ruli deploy has no option --force"],
      ["ruli nothing", "ruli does not accept"],
    ] as const,
  )("rejects %s", ([line, message]) => {
    // Arrange, Act
    const result = problem(line);

    // Assert
    expect(result).toContain(message);
  });
});
