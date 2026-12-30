export function supportsRelease(osRelease: string): boolean {
  const id = /^ID="?([a-z]+)"?$/m.exec(osRelease)?.[1];
  const version = /^VERSION_ID="?([0-9.]+)"?$/m.exec(osRelease)?.[1];

  return (id === "ubuntu" && (version === "24.04" || version === "26.04")) ||
    (id === "debian" && version === "13");
}
