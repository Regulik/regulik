import { type Table, tableLayout } from "./table.ts";

export interface Terminal {
  columns: number;
  color: boolean;
}

function badge(label: string, active: boolean) {
  const marker = active ? "●" : "○";
  return { label, active, marker, text: marker + " " + label };
}

type Badge = ReturnType<typeof badge>;

function styles(color: boolean) {
  const paint = (code: number) => (text: string) =>
    color ? `\x1b[${code}m${text}\x1b[0m` : text;

  const cyan = paint(36);
  // OSC 8 keeps the full URL visible even in terminals without hyperlink support.
  function link(url: string) {
    if (/\p{Cc}/u.test(url)) throw new Error("Invalid terminal link");
    return color ? cyan(`\x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\`) : url;
  }

  return {
    bold: paint(1),
    dim: paint(2),
    green: paint(32),
    cyan,
    link,
    red: paint(31),
    yellow: paint(33),
  };
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function timestamp(date: Date) {
  return dateFormat.format(date) + " UTC";
}

function page(...blocks: string[]) {
  return "\n" + blocks.filter(Boolean).join("\n\n") + "\n";
}

function createUi({ columns, color }: Terminal) {
  const { bold, dim, green, cyan, link, red, yellow } = styles(color);

  function table<T>(options: Table<T>) {
    const { width, body } = tableLayout(options, columns, dim);
    const count = options.rows.length + " total";
    const gap = Math.max(
      2,
      Math.min(width, columns, 60) - 2 - options.title.length - count.length,
    );
    const title = "  " + bold(options.title) + " ".repeat(gap) + dim(count);

    return page(title, body, options.footer ? dim("  " + options.footer) : "");
  }

  function badgeStyle(status: Badge) {
    return status.active ? green : dim;
  }

  function renderBadge(status: Badge) {
    return badgeStyle(status)(status.text);
  }

  function header(name: string, url: string, status: Badge) {
    const paint = badgeStyle(status);
    const gap = Math.max(
      2,
      Math.min(columns, 52) - 4 - name.length - status.label.length,
    );
    const separator = 4 + name.length + gap + status.label.length <= columns
      ? " ".repeat(gap)
      : "\n    ";

    return "  " + paint(status.marker) + " " + bold(name) + separator +
      paint(status.label) + "\n    " + link(url);
  }

  function compactRow(
    name: string,
    url: string,
    status: Badge,
    detail = "",
    note = "",
  ) {
    const suffix = detail ? " · " + detail : "";
    const fits =
      4 + name.length + status.text.length + suffix.length <= columns;
    return "  " + bold(name) + (fits ? "  " : "\n    ") + renderBadge(status) +
      (suffix ? dim(suffix) : "") + "\n    " + link(url) +
      (note ? "\n    " + dim(note) : "");
  }

  function section(title: string, fields: Record<string, string | number>) {
    const lines = ["  " + bold(title)];
    const width = Math.max(
      15,
      ...Object.keys(fields).map((key) => key.length + 2),
    );

    for (const [key, value] of Object.entries(fields)) {
      const prefix = "    " + key.padEnd(width);
      lines.push(
        prefix.length + String(value).length <= columns
          ? dim(prefix) + value
          : dim("    " + key) + "\n      " + value,
      );
    }

    return lines.join("\n");
  }

  function command(text: string) {
    return "    " + cyan("$ " + text);
  }

  function empty(message: string, hint: string, example: string) {
    return "  " + message + "\n\n  " + hint + "\n" + command(example);
  }

  function success(title: string, metadata?: string, notice?: string) {
    const lines = ["  " + green("✓") + " " + bold(title)];
    if (metadata) lines.push(dim("    " + metadata));
    if (notice) lines.push("    " + notice);

    return lines.join("\n");
  }

  function failure(
    message: string,
    detail?: string,
    example?: string,
    heading = "",
  ) {
    const lines = ["  " + red("✗") + " " + message];
    if (detail) lines.push(dim("    " + detail));

    return page(heading, lines.join("\n"), example ? command(example) : "");
  }

  function warning(message: string) {
    return "  " + yellow(message);
  }

  function secret(value: string, message: string) {
    return warning(message) + "\n\n    " + value;
  }

  return {
    secret,
    timestamp,
    page,
    table,
    header,
    compactRow,
    renderBadge,
    section,
    command,
    empty,
    success,
    failure,
    warning,
    bold,
    dim,
    green,
    link,
  };
}

export { badge, createUi };
