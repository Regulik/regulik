import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import { controlErrors } from "../../../packages/contracts/control-error.ts";
import { gatewayErrors } from "../../../packages/contracts/gateway-error.ts";
import { codeBlocks, pages, source } from "./pages.ts";

const docs = "apps/docs/src/content/docs/";
const agentTutorial = docs + "tutorials/build-with-an-agent.md";
const howTo = docs + "how-to/deploy-from-github.md";

const codes = new Set<string>(
  [...Object.values(controlErrors), ...Object.values(gatewayErrors)]
    .map((error) => error.code),
);

// The workflow is part of the prompt in one page and a block in the other.
function workflow(text: string): string {
  const block = text.slice(text.indexOf("name: Deploy to Regulik"));

  return block.slice(0, block.indexOf("```")).trim();
}

describe("documentation stays true to the code", () => {
  test.for(pages)("%s names only existing environment variables", (page) => {
    // Arrange
    const known = [
      "REGULIK_URL",
      "REGULIK_DEPLOY_TOKEN",
      "REGULIK_INSTALL_DIR",
    ];

    // Act
    const names = source(page).match(/\b(REGULIK|TINY_CLOUD)_[A-Z_]+/g) ?? [];

    // Assert
    expect(names.filter((name) => !known.includes(name))).toEqual([]);
  });

  test("the troubleshooting guide names only existing error codes", () => {
    // Arrange
    const guide = source(docs + "how-to/fix-a-deployment.md");

    // Act
    const named = [...guide.matchAll(/`([A-Z]+(?:_[A-Z]+)+)`/g)]
      .map((match) => match[1] ?? "")
      .filter((name) => !name.startsWith("REGULIK_"));

    // Assert
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((name) => !codes.has(name))).toEqual([]);
  });

  test("the agent prompt and the how-to share one workflow", () => {
    // Arrange
    // An agent may not be able to commit a lockfile, so its workflow cannot
    // use `npm ci`. That is the only allowed difference.
    const guide = String(codeBlocks(source(howTo), "yaml")[0])
      .replace("run: npm ci\n", "run: npm install\n");

    // Act
    const prompt = workflow(source(agentTutorial));

    // Assert
    expect(prompt).toBe(guide.trim());
  });

  test("the documented workflow passes exactly the action inputs", () => {
    // Arrange
    const action = parse(source("deploy/action.yml"));

    // Act
    const steps = parse(workflow(source(howTo))).jobs.deploy.steps;
    const deploy = steps.at(-1);

    // Assert
    expect(deploy.uses).toMatch(/^Regulik\/regulik\/deploy@/);
    expect(Object.keys(deploy.with)).toEqual(Object.keys(action.inputs));
  });

  test.for(pages.filter((page) => page.startsWith(docs)))(
    "%s has a title and a description",
    (page) => {
      // Arrange
      const text = source(page);

      // Act
      const frontmatter = parse(String(text.split("---")[1]));

      // Assert
      expect(frontmatter).toMatchObject({
        title: expect.any(String),
        description: expect.any(String),
      });
    },
  );
});
