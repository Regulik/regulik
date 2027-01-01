import { describe, expect, test } from "vitest";
import { cleanMarkdown } from "../scripts/agent-files.ts";
import transcripts from "../src/data/transcripts.json" with { type: "json" };
import { ansiSegments, styledLines } from "../src/lib/ansi.ts";
import {
  checkManifest,
  inspectBundle,
  sampleManifest,
} from "../src/lib/bundle-check.ts";
import { checkName } from "../src/lib/name-check.ts";
import { type SetupInput, setupPlan } from "../src/lib/setup-plan.ts";
import { toggleTheme } from "../src/lib/theme.ts";
import { versionRef } from "../src/lib/version.ts";

const input: SetupInput = {
  deployHostname: "deploy.example.com",
  applicationsDomain: "apps.example.com",
  address: "203.0.113.10",
  adminEmail: "you@example.com",
  application: "demo",
};

describe("setup planner", () => {
  test("fills every step with the reader's names", () => {
    // Arrange, Act
    const plan = setupPlan(input);

    // Assert
    expect(JSON.stringify(plan)).toContain("*.apps.example.com");
    expect(JSON.stringify(plan)).toContain(
      "curl https://demo.apps.example.com/_platform/health",
    );
  });

  test.for(
    [
      ["deployHostname", "a b; rm -rf /", "deployHostname"],
      ["adminEmail", "x'@example.com", "adminEmail"],
      ["deployHostname", "x.apps.example.com", "overlaps"],
      ["address", "999.0.0.1", "IPv4"],
      ["application", "admin", "reserved"],
    ] as const,
  )("shows no commands for %s = %s", ([field, value, message]) => {
    // Arrange
    const invalid = { ...input, [field]: value };

    // Act
    const plan = setupPlan(invalid);

    // Assert
    expect(plan).toEqual({
      errors: [expect.stringContaining(message)],
    });
  });
});

describe("bundle and manifest checks", () => {
  test("reports the size and SHA-256 of a bundle", async () => {
    // Arrange
    const bytes = new TextEncoder().encode("abc");

    // Act
    const report = await inspectBundle(bytes);

    // Assert
    expect(report).toEqual({
      size: 3,
      hash: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      problems: [],
    });
  });

  test("rejects a bundle above the server limit", async () => {
    // Arrange
    const bytes = new Uint8Array(1_000_001);

    // Act
    const report = await inspectBundle(bytes);

    // Assert
    expect(report.problems).toEqual([expect.stringContaining("larger")]);
  });

  test("accepts the sample manifest", () => {
    // Arrange
    const manifest = sampleManifest("0".repeat(64));

    // Act
    const issues = checkManifest(manifest);

    // Assert
    expect(issues).toEqual([]);
  });

  test("names the invalid manifest field", () => {
    // Arrange
    const manifest = sampleManifest("short");

    // Act
    const issues = checkManifest(manifest);

    // Assert
    expect(issues).toEqual([expect.stringMatching(/^artifactHash:/)]);
  });

  test.for(
    [
      ["my-app", true],
      ["www", false],
      ["My_App", false],
    ] as const,
  )("judges the name %s", ([name, ok]) => {
    // Arrange, Act
    const result = checkName(name);

    // Assert
    expect(result.ok).toBe(ok);
  });
});

test("Markdown copies drop markers and explain components", () => {
  // Arrange
  const markdown = "<!-- generated:x -->\n\ntext\n\n<Widget />\n";

  // Act
  const cleaned = cleanMarkdown(markdown);

  // Assert
  expect(cleaned).toBe(
    "\ntext\n\n_The HTML version of this page has an interactive example here._\n",
  );
});

test("Markdown copies turn feature cards into text", () => {
  // Arrange
  const markdown = '  <FeatureCard title="One" icon="file">\n' +
    "    First line\n    second.\n  </FeatureCard>\n## Next\n";

  // Act
  const cleaned = cleanMarkdown(markdown);

  // Assert
  expect(cleaned).toBe("**One**\nFirst line\nsecond.\n\n## Next\n");
});

describe("terminal colors", () => {
  test("splits escape codes into styled segments", () => {
    // Arrange
    const text =
      "\x1b[32m✓\x1b[0m \x1b[36m\x1b]8;;https://a\x1b\\a\x1b]8;;\x1b\\\x1b[0m";

    // Act
    const segments = ansiSegments(text);

    // Assert
    expect(segments).toEqual([
      { text: "✓", style: "green" },
      { text: " ", style: "" },
      { text: "a", style: "cyan" },
    ]);
  });

  test.for(transcripts)("$id colors exactly the plain output", (sample) => {
    // Arrange, Act
    const text = ansiSegments(sample.ansi).map((segment) => segment.text);

    // Assert
    expect(text.join("")).toBe(sample.output);
    expect(sample.ansi).not.toBe(sample.output);
  });
});

test.for(
  [
    ["dark", "dark", { theme: "light", stored: "light" }],
    ["light", "light", { theme: "dark", stored: "dark" }],
    ["light", "dark", { theme: "dark", stored: "" }],
    ["dark", "light", { theme: "light", stored: "" }],
  ] as const,
)("switching from %s on a %s system", ([current, system, expected]) => {
  // Arrange, Act
  const next = toggleTheme(current, system);

  // Assert
  expect(next).toEqual(expected);
});

test("styled ranges are given line by line", () => {
  // Arrange
  const text = "a \x1b[1mbold\x1b[0m\n\x1b[32mok\x1b[0m";

  // Act
  const lines = styledLines(text);

  // Assert
  expect(lines).toEqual([
    [{ columnStart: 2, columnEnd: 6, style: "bold" }],
    [{ columnStart: 0, columnEnd: 2, style: "green" }],
  ]);
});

test.for(
  [
    ["v2026.12.30", "v2026.12.30"],
    ["v2026.12.30-3-g4bc95b2", "4bc95b2"],
    ["4bc95b2", "4bc95b2"],
    ["unreleased", "main"],
  ] as const,
)("the footer version %s links to %s", ([version, ref]) => {
  // Arrange, Act
  const result = versionRef(version);

  // Assert
  expect(result).toBe(ref);
});
