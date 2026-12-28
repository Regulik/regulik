interface Column<T> {
  title: string;
  value: (row: T) => string;
  style?: (text: string, row: T) => string;
  align?: "left" | "right";
  minWidth?: number;
}

export interface Table<T> {
  title: string;
  rows: readonly T[];
  columns: readonly Column<T>[];
  compact: (row: T) => string;
  footer?: string;
}

// Measure plain single-cell text before adding colors or hyperlinks.
export function tableLayout<T>(
  { rows, columns, compact }: Table<T>,
  available: number,
  dim: (text: string) => string,
): { width: number; body: string } {
  const layout = columns.map((column, index) => {
    const size = rows.reduce(
      (max, row) => Math.max(max, column.value(row).length),
      Math.max(column.title.length, column.minWidth ?? 0),
    );

    function cell(text: string, styled = text) {
      const padding = " ".repeat(size - text.length);
      if (column.align === "right") return padding + styled;

      return index === columns.length - 1 ? styled : styled + padding;
    }

    function render(row: T) {
      const text = column.value(row);
      return cell(text, column.style?.(text, row));
    }

    return { size, heading: cell(column.title), render };
  });

  const width = layout.reduce((total, column) => total + 2 + column.size, 0);
  if (width > available) {
    return { width, body: rows.map(compact).join("\n\n") };
  }

  const heading = layout.map((column) => column.heading).join("  ");
  const lines = [dim("  " + heading)];

  for (const row of rows) {
    lines.push("  " + layout.map((column) => column.render(row)).join("  "));
  }

  return { width, body: lines.join("\n") };
}
