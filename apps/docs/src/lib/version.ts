// The Git ref behind the version shown in the footer, as `git describe` prints
// it: a tag, a commit hash, or "<tag>-<commits>-g<hash>" after a tag.
export function versionRef(version: string): string {
  if (version === "unreleased") return "main";

  return version.match(/-\d+-g([0-9a-f]+)$/)?.[1] ?? version;
}
