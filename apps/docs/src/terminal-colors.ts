// Colors ruli output in code blocks the way the terminal and the home page do.
// The Markdown stays plain text, for copying and for agents.
import {
  definePlugin,
  ExpressiveCodeAnnotation,
} from "@astrojs/starlight/expressive-code";
import { h } from "@astrojs/starlight/expressive-code/hast";
import samples from "./data/transcripts.json" with { type: "json" };
import { styledLines, termClass } from "./lib/ansi.ts";

type Render = ExpressiveCodeAnnotation["render"];

class TerminalStyle extends ExpressiveCodeAnnotation {
  readonly #className: string;

  constructor(columnStart: number, columnEnd: number, style: string) {
    super({ inlineRange: { columnStart, columnEnd } });
    this.#className = termClass(style);
  }

  render({ nodesToTransform }: Parameters<Render>[0]): ReturnType<Render> {
    return nodesToTransform.map((node) =>
      h("span", { class: this.#className }, node)
    );
  }
}

export function terminalColors() {
  return definePlugin({
    name: "ruli terminal colors",
    hooks: {
      // After syntax highlighting, which gives plain text a color of its own.
      postprocessAnnotations: ({ codeBlock }) => {
        if (codeBlock.language !== "text") return;

        const lines = codeBlock.getLines();
        const code = lines.map((line) => line.text).join("\n");
        const sample = samples.find((item) => item.output === code);
        if (!sample) return;

        styledLines(sample.ansi).forEach((ranges, index) => {
          const line = lines[index];
          if (!line) return;

          for (const annotation of [...line.getAnnotations()]) {
            line.deleteAnnotation(annotation);
          }
          for (const { columnStart, columnEnd, style } of ranges) {
            line.addAnnotation(
              new TerminalStyle(columnStart, columnEnd, style),
            );
          }
        });
      },
    },
  });
}
