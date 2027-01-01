export type Theme = "light" | "dark";

// What a click on the theme switch does. Choosing the system's own theme stores
// nothing, so the site follows the system again: two positions, no "auto".
export function toggleTheme(
  current: Theme,
  system: Theme,
): { theme: Theme; stored: Theme | "" } {
  const theme = current === "dark" ? "light" : "dark";

  return { theme, stored: theme === system ? "" : theme };
}
