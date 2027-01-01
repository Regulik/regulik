// Turns the escape sequences that ruli prints into styled segments.

export interface Segment {
  text: string;
  style: string;
}

// The SGR codes of ruli's terminal UI.
const styles: Record<string, string> = {
  "1": "bold",
  "2": "dim",
  "31": "red",
  "32": "green",
  "33": "yellow",
  "36": "cyan",
};

export function ansiSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  const active = new Set<string>();

  // OSC 8 hyperlinks keep their visible text; SGR codes change the style.
  // deno-lint-ignore no-control-regex
  const parts = text.replace(/\x1b\]8;;[^\x1b]*\x1b\\/g, "")
    // deno-lint-ignore no-control-regex
    .split(/\x1b\[(\d+)m/);

  parts.forEach((part, index) => {
    if (index % 2) {
      if (part === "0") active.clear();
      else if (styles[part]) active.add(styles[part]);
    } else if (part) {
      segments.push({ text: part, style: [...active].join(" ") });
    }
  });

  return segments;
}

// The same class names on the home page and in code blocks: see brand.css.
export function termClass(style: string): string {
  return style.split(" ").filter(Boolean).map((name) => "term-" + name)
    .join(" ");
}

export interface Range {
  columnStart: number;
  columnEnd: number;
  style: string;
}

// The styled ranges of each line, for renderers that work line by line.
export function styledLines(ansi: string): Range[][] {
  const lines: Range[][] = [[]];
  let column = 0;

  for (const { text, style } of ansiSegments(ansi)) {
    text.split("\n").forEach((part, index) => {
      if (index) {
        lines.push([]);
        column = 0;
      }
      if (part && style) {
        lines.at(-1)?.push({
          columnStart: column,
          columnEnd: column + part.length,
          style,
        });
      }
      column += part.length;
    });
  }

  return lines;
}
