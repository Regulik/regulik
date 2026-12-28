import type {
  Application,
  ApplicationView,
} from "../../../../../packages/contracts/application.ts";

// List the public fields explicitly so that new internal ones stay private.
export function describe(application: Application): ApplicationView {
  return {
    id: application.id,
    name: application.name,
    domain: {
      hostname: application.domain.hostname,
      state: application.domain.state,
    },
    activeReleaseId: application.activeReleaseId,
    tokenGeneration: application.tokenGeneration,
    revision: application.revision,
    createdAt: application.createdAt,
    url: "https://" + application.domain.hostname,
    status: application.activeReleaseId === null ? "registered" : "ready",
  };
}
