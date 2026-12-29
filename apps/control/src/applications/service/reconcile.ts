import type {
  ApplicationName,
  ApplicationView,
  OperationKey,
} from "../../../../../packages/contracts/application.ts";
import { describe } from "../domain/application.ts";
import type { ApplicationRepository } from "./repository.ts";
import {
  type Outcome,
  type Publication,
  type PublicationFailed,
  toOutcome,
} from "./submit-release.ts";

// Finishes the saved publication of an application.
export async function reconcile(
  repository: ApplicationRepository,
  publication: Pick<Publication, "reconcile">,
  name: ApplicationName,
  key: OperationKey,
): Promise<
  | { error: "not_found" | "nothing_to_reconcile" }
  | PublicationFailed
  | (Outcome & { application: ApplicationView })
> {
  const application = repository.get(name);
  if (!application) return { error: "not_found" as const };

  const result = await publication.reconcile(key, application.id);
  if (result.kind === "none") return { error: "nothing_to_reconcile" as const };
  if (result.kind === "key_reused") {
    return { error: "token_key_conflict" as const };
  }

  const outcome = toOutcome(result);
  if ("error" in outcome) return outcome;

  return { application: describe(application), ...outcome };
}
