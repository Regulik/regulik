import pRetry, { type Options } from "p-retry";
import type { PublicationService } from "../service/publication-service.ts";

// Five attempts over half a minute, while the Gateway is still starting.
const startup: Options = { retries: 4, minTimeout: 2000, factor: 2 };

// A finite series at startup, not polling.
export async function recoverPublications(
  publication: Pick<PublicationService, "recover">,
  options: Options = startup,
): Promise<void> {
  await pRetry(async () => {
    const { gatewayUnreachable } = await publication.recover();
    if (gatewayUnreachable) throw new Error("Gateway did not respond");
  }, options);
}
