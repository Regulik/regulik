export const demo = {
  id: "app-1",
  name: "demo",
  domain: { hostname: "demo.example.com", state: "pending" },
  url: "https://demo.example.com",
  status: "ready",
  activeReleaseId: "release-12",
  revision: 12,
  tokenGeneration: 3,
  createdAt: "2026-12-18T14:32:00.000Z",
};

export const issued = { application: demo, token: "d".repeat(86) };

export function issuedAt(
  tokenGeneration: number,
  name = demo.name,
): typeof issued {
  return {
    application: { ...demo, name, tokenGeneration },
    token: issued.token,
  };
}

export const mismatchedDomain = {
  application: { ...demo, url: "https://other.example.com" },
  token: "e".repeat(86),
};
